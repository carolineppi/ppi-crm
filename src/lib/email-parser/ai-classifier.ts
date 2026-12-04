import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import { deconstructEmailThread, DeconstructedEmail } from './thread-cleaner';
import { evaluatePrecedenceRules, PrecedenceEvaluation } from './precedence-rules';
import { getYearFromIsoOrDate } from '@/lib/date-utils';

export const aiEmailAnalysisSchema = z.object({
  // 1. Quick Categorization Stickers
  sticker: z
    .enum(['ITB', 'Addendum', 'Won', 'Lost', 'Spam', 'General'])
    .describe(
      'Categorization sticker: ITB (Invitation to Bid), Addendum (drawings/scope updates for ongoing bid), Won (award/contract), Lost (rejection), Spam (noise/marketing)'
    ),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().describe('1-2 sentence explanation of why this sticker was chosen'),

  // 2. Forwarded Email Extraction
  isForwarded: z
    .boolean()
    .describe('True if this email was forwarded by a coworker (e.g. partitionplus.com, ppi.com)'),
  forwardedBy: z
    .string()
    .nullable()
    .describe('Name or email of the coworker who forwarded the email'),
  originalSenderEmail: z
    .string()
    .nullable()
    .describe('The real external General Contractor or client email from the forwarded headers'),
  originalSenderName: z
    .string()
    .nullable()
    .describe('The real external General Contractor or client person name'),
  originalSubject: z
    .string()
    .nullable()
    .describe('The original subject line stripped of FW: / Fwd:'),

  // 3. Project & Scope Details
  projectName: z
    .string()
    .nullable()
    .describe('Clean project or facility name (e.g. "St. Jude Clinic", "Kroger #399")'),
  projectAddress: z
    .string()
    .nullable()
    .describe('Full project street address, city, state, and ZIP if mentioned (e.g. "123 Main St, Austin, TX 78701")'),
  projectAddressStreet: z
    .string()
    .nullable()
    .describe('Project street address only (e.g. "123 Main St") if mentioned, else null'),
  projectAddressCity: z
    .string()
    .nullable()
    .describe('Project city name only (e.g. "Austin") if mentioned, else null'),
  projectAddressState: z
    .string()
    .nullable()
    .describe('2-letter US state abbreviation (e.g. "TX", "AR", "VA") if mentioned, else null'),
  projectAddressZip: z
    .string()
    .nullable()
    .describe('5-digit ZIP code if mentioned, else null'),
  jobCode: z
    .string()
    .nullable()
    .describe('Job number or code if referenced in subject or body (e.g. 26-0208ST, 25-0803ST)'),
  clientCompany: z
    .string()
    .nullable()
    .describe('Name of the General Contractor firm (e.g. Keller Brothers, Gilbane, Turner)'),
  bidDueDate: z
    .string()
    .nullable()
    .describe('Bid deadline / due date in YYYY-MM-DD format if mentioned anywhere in subject or body, else null'),
  bidDueTime: z
    .string()
    .nullable()
    .describe('Bid due time (e.g. "2:00 PM") if mentioned, else null'),
  agreesWithMl: z
    .boolean()
    .describe('True if your chosen sticker agrees with the first-round ML classification provided in the prompt, false if you disagree'),
  scopeSummary: z
    .string()
    .describe(
      '1-2 sentence executive summary of the trade package or work requested (e.g. Toilet partitions, Lockers, Fire extinguishers)'
    ),

  // 4. Intelligent Matching to Existing Internal Bid Numbers (for Addendum, Won, Lost, and Multi-GC ITBs)
  matchedBidNumber: z
    .string()
    .nullable()
    .describe(
      'If this matches an existing project (Addendum, Won, Lost, or another GC bidding the SAME project name/address), the matching internal BID-YY-XXXX number, or null if new'
    ),
  matchConfidence: z
    .number()
    .min(0)
    .max(1)
    .describe('Confidence score in matching this email to an existing internal bid number'),
  matchReason: z
    .string()
    .nullable()
    .describe(
      'Explanation of why this email matches the existing bid (e.g. "Same project name Kroger #399 and address, different bidding contractor")'
    ),

  // 5. Due Date Revision Detection (Crucial for Addendums)
  isDueDateRevised: z
    .boolean()
    .describe('True if this email is an addendum/bulletin that specifically postpones, extends, or updates the bid due date'),
  revisedDueDate: z
    .string()
    .nullable()
    .describe('The new or postponed bid due date/time if explicitly updated in this email, else null'),
  dueDateRevisionNotes: z
    .string()
    .nullable()
    .describe('Brief explanation of the date change (e.g. "Bid date extended from 11/15 to 11/22 per Addendum 2")'),

  // 6. GC Prime Award Status
  isGcWonPrime: z
    .boolean()
    .describe('True if the General Contractor has won the prime contract and is now collecting/finalizing subcontractor quotes or awarding our quote'),
});

export type AIEmailAnalysis = z.infer<typeof aiEmailAnalysisSchema>;

export interface ActiveBidSummary {
  bidNumber: string;
  projectName: string | null;
  clientCompany: string | null;
  projectAddress?: string | null;
  jobCode?: string | null;
}

/**
 * Analyzes incoming emails with hierarchical precedence and thread deconstruction.
 * Uses strict construction domain rules: Won > Lost > Addendum > Spam > ITB.
 * Historical "Invitation to Bid" quotes in forwarded threads will NOT misclassify Addendums.
 */
export async function analyzeEmailWithAI(input: {
  subject: string;
  bodyText: string;
  senderEmail: string;
  senderName?: string | null;
  receivedAt?: string | null;
  attachmentFilenames?: string[];
  activeBids?: ActiveBidSummary[];
  mlPrediction?: {
    predictedClass: string;
    sticker: string;
    confidence: number;
  };
}): Promise<AIEmailAnalysis> {
  // 1. Thread deconstruction: split top message from quoted forwarded history
  const deconstructed: DeconstructedEmail = deconstructEmailThread(
    input.subject,
    input.bodyText,
    input.senderEmail,
    input.senderName
  );

  // 2. Deterministic precedence evaluation
  const precedence: PrecedenceEvaluation = evaluatePrecedenceRules({
    cleanSubject: deconstructed.cleanSubject,
    topMessage: deconstructed.topMessage,
    forwardedBody: deconstructed.forwardedBody,
    attachmentFilenames: input.attachmentFilenames || [],
    senderEmail: input.senderEmail,
  });

  const apiKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return buildFallbackAnalysis(input, deconstructed, precedence);
  }

  const google = createGoogleGenerativeAI({ apiKey });

  const activeBidsContext =
    input.activeBids && input.activeBids.length > 0
      ? `\nCURRENT ACTIVE INTERNAL BIDS TO MATCH AGAINST:\n${JSON.stringify(input.activeBids, null, 2)}\n`
      : '\nNo existing active internal bids currently in database.\n';

  const precedenceHint = precedence.matched
    ? `\n*** PRECEDENCE ENGINE PRE-CHECK ***\nMatched Rule: ${precedence.matchedRule}\nIndicated Sticker: "${precedence.sticker}" (${precedence.ruleReason})\nAssign sticker "${precedence.sticker}" unless there is undeniable contradicting evidence.\n***********************************\n`
    : '';

  const mlContext = input.mlPrediction
    ? `\n*** FIRST-ROUND ML CLASSIFICATION (SECOND-ROUND CONFIRMATION REQUIRED) ***\nThe ML model classified this email as: "${input.mlPrediction.sticker}" (class: "${input.mlPrediction.predictedClass}", ${input.mlPrediction.confidence}% confidence).\nConfirm if you agree (set agreesWithMl: true and match the sticker) OR if you disagree, set agreesWithMl: false, pick the correct sticker, and explain why in reasoning.\n*****************************************************************************\n`
    : '';

  const sentYear = getYearFromIsoOrDate(input.receivedAt);

  const prompt = `You are an expert commercial construction estimating assistant.
Your job is to categorize this incoming email and extract structured project data.

=======================================================
HIERARCHICAL CATEGORY PRECEDENCE (STRICTLY ENFORCED):
=======================================================
1. "Won": Award notification, Notice to Proceed, Subcontract agreement, or Purchase Order. (Trumps everything!).
2. "Lost": Regret to inform, awarded to another bidder, project cancelled. (Trumps ITB!).
3. "Addendum": Scope revisions, Addendum #, updated drawings, revised plans, bulletin, RFI responses, or extended bid dates for an ONGOING job.
   >>> CRITICAL RULE: If the email subject, attachments, or top note mentions "Addendum", "Bulletin", or revised plans, the sticker MUST BE "Addendum", EVEN IF the quoted forwarded thread below contains the words "INVITATION TO BID"! Historical thread quotes must never turn an Addendum into an ITB! <<<
4. "Spam": Marketing solicitations, payroll offers, merchant financing, out-of-office automated notes.
5. "ITB": Invitation to Bid. A brand NEW bidding opportunity or new RFP needing a new estimator assignment.

${precedenceHint}
${mlContext}
${activeBidsContext}

IMPORTANT EXTRACTION RULES:
- Extract the job site address carefully into projectAddress, projectAddressStreet, projectAddressCity, projectAddressState (2-letter code), and projectAddressZip whenever mentioned in the email subject or body.
- Extract the bid due date into bidDueDate in YYYY-MM-DD format (and bidDueTime like "2:00 PM" if present). Look for "Bid Date", "Due Date", "Bids Due", "Submit By", "Proposal Due", etc. If a due date only specifies a month and day without a year (e.g., "Nov 20" or "11/20"), assume the year is ${sentYear} (the year the ITB was sent).

=======================================================
FEW-SHOT EXAMPLES:
=======================================================
Example 1 (Forwarded Addendum):
Subject: "FW: INVITATION TO BID: Kroger #399 Expansion"
Top Note: "Estimator, see attached Addendum #1 with revised floor plans."
Attachments: ["Addendum_1.pdf", "Floor_Plans_Rev1.dwg"]
-> sticker: "Addendum", reasoning: "Addendum #1 issued for existing Kroger bid with revised drawings."

Example 2 (Job Award):
Subject: "Subcontract Agreement - St. Jude Health Center"
Top Note: "Attached is the executed subcontract agreement. Please sign and return."
Attachments: ["Subcontract_Agreement.pdf"]
-> sticker: "Won", reasoning: "Executed subcontract agreement issued for St. Jude project."

Example 3 (Rejection Notice):
Subject: "Project 25-0810 - Contractor Selection"
Top Note: "We regret to inform you that we have selected another bidder for this package."
-> sticker: "Lost", reasoning: "Client selected another subcontractor."

Example 4 (New Bid Invitation):
Subject: "INVITATION TO BID: Lincoln High School Science Wing"
Top Note: ""
Body: "Gilbane Building Co invites your firm to bid on toilet partitions and accessories. Bids due Nov 20."
-> sticker: "ITB", reasoning: "New direct invitation to bid from Gilbane requiring estimator assignment."

=======================================================
EMAIL TO EVALUATE:
=======================================================
Immediate Sender: ${input.senderName ? `${input.senderName} <${input.senderEmail}>` : input.senderEmail}
Email Sent / Received Date: ${input.receivedAt || 'Unknown'}
Clean Subject: ${deconstructed.cleanSubject}
Original Subject (if fwd): ${deconstructed.originalSubject || deconstructed.cleanSubject}
Attachments: ${input.attachmentFilenames?.join(', ') || 'None'}

Top Note from Sender / Coworker:
"""
${deconstructed.topMessage || '(No top message)'}
"""

Original GC / Client Sender (from forwarded header):
${deconstructed.originalSenderName ? `${deconstructed.originalSenderName} <${deconstructed.originalSenderEmail}>` : deconstructed.originalSenderEmail}

Forwarded Email Body Core:
"""
${deconstructed.forwardedBody.slice(0, 3500)}
"""`;

  // Try active Gemini models with fallback
  const modelsToTry = ['gemini-flash-lite-latest', 'gemini-2.0-flash'];

  for (const modelName of modelsToTry) {
    try {
      const result = await generateObject({
        model: google(modelName),
        schema: aiEmailAnalysisSchema,
        prompt,
      });

      // Post-validation: If precedence engine decisively found Addendum or Won, enforce it
      const aiObject = result.object;
      if (precedence.matched && (precedence.sticker === 'Addendum' || precedence.sticker === 'Won' || precedence.sticker === 'Lost')) {
        if (aiObject.sticker === 'ITB') {
          aiObject.sticker = precedence.sticker;
          aiObject.reasoning = `${precedence.ruleReason} (Overrode ITB via precedence engine).`;
        }
      }

      return aiObject;
    } catch (err: any) {
      console.warn(`Gemini model ${modelName} failed, trying next:`, err?.message || err);
    }
  }

  // If all models failed, use the deterministic fallback
  return buildFallbackAnalysis(input, deconstructed, precedence);
}

function buildFallbackAnalysis(
  input: {
    subject: string;
    bodyText: string;
    senderEmail: string;
    senderName?: string | null;
    attachmentFilenames?: string[];
  },
  deconstructed: DeconstructedEmail,
  precedence: PrecedenceEvaluation
): AIEmailAnalysis {
  const sticker = precedence.matched ? precedence.sticker : 'ITB';

  return {
    sticker,
    confidence: precedence.matched ? precedence.confidence : 0.8,
    reasoning: precedence.matched ? precedence.ruleReason : 'Precedence engine analysis',
    isForwarded: deconstructed.isForwarded,
    forwardedBy: deconstructed.forwardedBy,
    originalSenderEmail: deconstructed.originalSenderEmail,
    originalSenderName: deconstructed.originalSenderName,
    originalSubject: deconstructed.originalSubject,
    projectName: null,
    projectAddress: null,
    projectAddressStreet: null,
    projectAddressCity: null,
    projectAddressState: null,
    projectAddressZip: null,
    jobCode: null,
    clientCompany: null,
    bidDueDate: null,
    bidDueTime: null,
    agreesWithMl: true,
    scopeSummary: deconstructed.cleanSubject,
    matchedBidNumber: null,
    matchConfidence: 0,
    matchReason: null,
    isDueDateRevised: false,
    revisedDueDate: null,
    dueDateRevisionNotes: null,
    isGcWonPrime: false,
  };
}
