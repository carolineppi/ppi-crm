import { normalizeDateToYyyyMmDd } from '@/lib/date-utils';

export type PlatformName = 'BuildingConnected' | 'TradeTapp' | 'Procore' | 'SmartBid' | null;

export interface PlatformParseResult {
  platform: PlatformName;
  suggestedSticker:
    | 'ITB'
    | 'Addendum / RFI'
    | 'Date Reminder'
    | 'Won'
    | 'Lost'
    | 'General'
    | 'Spam'
    | null;
  reasoning: string | null;
  projectName: string | null;
  clientCompany: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressZip: string | null;
  bidDueDate: string | null;
  bidDueTime: string | null;
  scopeSummary: string | null;
  portalUrl: string | null;
  downloadUrl: string | null;
  accessKey: string | null;
}

const US_STATE_NAMES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL',
  indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA',
  maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
  mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
  oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
};

function decodeEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\u00a0/g, ' ')
    .replace(/\u200c/g, '');
}

function htmlToPlainLines(html: string): string {
  return decodeEntities(
    html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\r?\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeState(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/[.,-]+$/, '').trim();
  if (/^[A-Za-z]{2}$/.test(clean)) return clean.toUpperCase();
  const mapped = US_STATE_NAMES[clean.toLowerCase()];
  return mapped || clean || null;
}

function parseAddressParts(raw: string | null | undefined): {
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
} {
  if (!raw) return { street: null, city: null, state: null, zip: null };
  let cleaned = decodeEntities(raw)
    .replace(/\s*\r?\n\s*/g, ', ')
    .replace(/,?\s*United States(?: of America)?\.?$/i, '')
    .replace(/,?\s*USA\.?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // SmartBid style: "18618 Crestwood Drive - Hagerstown , MD 21742-"
  cleaned = cleaned.replace(/\s*-\s*$/, '').replace(/\s+-\s+/g, ', ');

  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return { street: null, city: null, state: null, zip: null };
  if (parts.length === 1) return { street: parts[0], city: null, state: null, zip: null };

  // Try matching State + optional ZIP in last segment
  const last = parts[parts.length - 1];
  const szMatch = last.match(/^([A-Za-z .]+?)\s+(\d{5})(?:-\d{4})?$/);
  if (szMatch) {
    const state = normalizeState(szMatch[1]);
    const zip = szMatch[2];
    const city = parts.length >= 2 ? parts[parts.length - 2] : null;
    const street = parts.length >= 3 ? parts.slice(0, -2).join(', ') : null;
    return { street, city, state, zip };
  }

  // Try "City, ST" without zip
  const stateOnly = normalizeState(last);
  if (stateOnly && /^[A-Z]{2}$/.test(stateOnly) && parts.length >= 2) {
    const city = parts[parts.length - 2];
    const street = parts.length >= 3 ? parts.slice(0, -2).join(', ') : null;
    return { street, city, state: stateOnly, zip: null };
  }

  // Try ZIP as last token, State as second-to-last
  if (/^\d{5}(?:-\d{4})?$/.test(last) && parts.length >= 3) {
    const zip = last.slice(0, 5);
    const state = normalizeState(parts[parts.length - 2]);
    const city = parts.length >= 3 ? parts[parts.length - 3] : null;
    const street = parts.length >= 4 ? parts.slice(0, -3).join(', ') : null;
    return { street, city, state, zip };
  }

  return {
    street: parts[0] || null,
    city: parts[1] || null,
    state: parts[2] ? normalizeState(parts[2]) : null,
    zip: null,
  };
}

function extractDateAndTime(raw: string | null | undefined): {
  date: string | null;
  time: string | null;
} {
  if (!raw) return { date: null, time: null };
  const clean = decodeEntities(raw).replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  const timeMatch = clean.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM))\b/i);
  const time = timeMatch ? timeMatch[1].toUpperCase().replace(/\s+/, ' ') : null;

  const datePart = clean
    .replace(/\b(?:at|by)\s+\d{1,2}:\d{2}\s*(?:AM|PM)\b.*$/i, '')
    .replace(/\b\d{1,2}:\d{2}\s*(?:AM|PM)\b.*$/i, '')
    .replace(/\([A-Z]{2,4}\)\s*$/i, '')
    .trim();

  const date = normalizeDateToYyyyMmDd(datePart) || normalizeDateToYyyyMmDd(clean);
  return { date, time };
}

function extractUrls(text: string, html: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (u: string) => {
    const clean = u.replace(/[)>\]"']+$/g, '').trim();
    if (clean.startsWith('http') && !seen.has(clean)) {
      seen.add(clean);
      urls.push(clean);
    }
  };

  for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
    add(decodeEntities(m[1]));
  }
  for (const m of text.matchAll(/https?:\/\/[^\s<>)"']+/gi)) {
    add(m[0]);
  }
  return urls;
}

function emptyResult(platform: PlatformName): PlatformParseResult {
  return {
    platform,
    suggestedSticker: null,
    reasoning: null,
    projectName: null,
    clientCompany: null,
    contactName: null,
    contactPhone: null,
    contactEmail: null,
    addressStreet: null,
    addressCity: null,
    addressState: null,
    addressZip: null,
    bidDueDate: null,
    bidDueTime: null,
    scopeSummary: null,
    portalUrl: null,
    downloadUrl: null,
    accessKey: null,
  };
}

function parseTradeTapp(
  senderName: string,
  subject: string,
  text: string,
  urls: string[]
): PlatformParseResult {
  const res = emptyResult('TradeTapp');
  res.suggestedSticker = 'General';
  res.reasoning = 'TradeTapp subcontractor qualification / prequalification questionnaire (not a project ITB).';

  const companyMatch =
    senderName.match(/^(.+?)\s+via\s+TradeTapp$/i) ||
    subject.match(/^(.+?)\s+has invited you to qualify/i) ||
    text.match(/Contact\s+([^\r\n<]+?)\s*</i);
  res.clientCompany = companyMatch?.[1]?.trim() || null;

  const contactMatch = text.match(/([A-Z][^\r\n]+?)\s+from\s+([^\r\n]+?)\s+has invited you/i);
  if (contactMatch) {
    res.contactName = contactMatch[1].trim();
    if (!res.clientCompany) res.clientCompany = contactMatch[2].trim();
  }

  const emailMatch = text.match(/Contact\s+[^\r\n<]*<([^>\s]+@[^>\s]+)>/i);
  res.contactEmail = emailMatch?.[1]?.trim() || null;

  res.projectName = subject.trim() || 'Qualification Questionnaire';
  res.portalUrl =
    urls.find((u) => u.includes('app.buildingconnected.com/_/risk/qual-invite')) ||
    urls.find((u) => u.includes('tradetapp.com/ls/click')) ||
    null;

  return res;
}

function parseBuildingConnected(
  senderName: string,
  subject: string,
  text: string,
  urls: string[]
): PlatformParseResult {
  const res = emptyResult('BuildingConnected');
  const normText = text.replace(/\*/g, '').replace(/\r/g, '');
  const lowerSubj = subject.toLowerCase();

  // Extract Lead & Company from header or Client Details
  const inviteHeader = normText.match(
    /([A-Z][A-Za-z.' -]{1,50})\s+from\s+([^\n]+?)\s+has\s+invited\s+you\s+to\s+bid\s+on\s*\n+([^\n]+)/i
  );
  const msgHeader = normText.match(
    /([A-Z][A-Za-z.' -]{1,50})\s+(?:of|from)\s+([^\n]+?)\s+sent\s+(?:your\s+company\s+|you\s+)?a\s+message\s+about\s*\n+([^\n]+)/i
  );

  let rawProjectLine: string | null = null;
  if (inviteHeader) {
    res.contactName = inviteHeader[1].trim();
    res.clientCompany = inviteHeader[2].trim();
    rawProjectLine = inviteHeader[3].trim();
    res.suggestedSticker = 'ITB';
    res.reasoning = `BuildingConnected ITB invitation from ${res.clientCompany}.`;
  } else if (msgHeader) {
    res.contactName = msgHeader[1].trim();
    res.clientCompany = msgHeader[2].trim();
    rawProjectLine = msgHeader[3].trim();
  }

  // Fallback senderName: "Karan Singh (Potomac Construction)"
  if (!res.clientCompany && senderName) {
    const sMatch = senderName.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (sMatch) {
      res.contactName = res.contactName || sMatch[1].trim();
      res.clientCompany = sMatch[2].trim();
    }
  }

  // NDA message format
  if (!rawProjectLine) {
    const ndaMatch = normText.match(/sent you a\s+message about\s+([^\n]+)/i);
    if (ndaMatch) rawProjectLine = ndaMatch[1].trim();
  }

  if (rawProjectLine) {
    const colonIdx = rawProjectLine.indexOf(':');
    if (colonIdx > 2 && colonIdx < rawProjectLine.length - 2) {
      res.projectName = rawProjectLine.slice(0, colonIdx).trim();
      res.scopeSummary = rawProjectLine.slice(colonIdx + 1).trim();
    } else {
      res.projectName = rawProjectLine;
    }
  }

  // Categorize non-invite BuildingConnected emails cleanly
  if (!res.suggestedSticker) {
    if (/reminder|due soon|closing soon|deadline/i.test(lowerSubj)) {
      res.suggestedSticker = 'Date Reminder';
      res.reasoning = 'BuildingConnected bid deadline reminder.';
    } else if (/awarded|you won|contract awarded/i.test(lowerSubj)) {
      res.suggestedSticker = 'Won';
      res.reasoning = 'BuildingConnected award notification.';
    } else if (/not awarded|bid results|declined|lost/i.test(lowerSubj)) {
      res.suggestedSticker = 'Lost';
      res.reasoning = 'BuildingConnected bid outcome notice.';
    } else {
      res.suggestedSticker = 'Addendum / RFI';
      res.reasoning = `BuildingConnected project update / message (${subject}).`;
    }
  }

  // Location inside Project Details (avoids footer 925 Mission St & GC Client Details office)
  const locMatch = normText.match(/\bLocation:\s*\n+([^\n]+)/i);
  if (locMatch) {
    const parsedLoc = parseAddressParts(locMatch[1]);
    res.addressStreet = parsedLoc.street;
    res.addressCity = parsedLoc.city;
    res.addressState = parsedLoc.state;
    res.addressZip = parsedLoc.zip;
  }

  // Bid Due date inside Project Details
  const dueMatch = normText.match(/\bBid\s*Due:\s*\n+([^\n]+)/i);
  if (dueMatch) {
    const dt = extractDateAndTime(dueMatch[1]);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  // Client Details section
  const leadMatch = normText.match(/\bLead:\s*\n+([^\n]+)/i);
  if (leadMatch && !res.contactName) {
    res.contactName = leadMatch[1].trim();
  }

  const clientSectionIdx = normText.search(/\bClient Details\b/i);
  if (clientSectionIdx !== -1) {
    const clientBlock = normText.slice(clientSectionIdx, clientSectionIdx + 600);
    const phoneMatch = clientBlock.match(/(\+?1?[-.\s(]*\d{3}[-.\s)]*\d{3}[-.\s]*\d{4})/);
    if (phoneMatch) res.contactPhone = phoneMatch[1].trim();
    const emailMatch = clientBlock.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
    if (emailMatch && !emailMatch[1].includes('buildingconnected.com')) {
      res.contactEmail = emailMatch[1].trim();
    }
    const compMatch = clientBlock.match(/\bcompany\s*\n+([^\n]+)/i);
    if (compMatch && !res.clientCompany) {
      res.clientCompany = compMatch[1].trim();
    }
  }

  // Portal URL priority: direct RFP bid link > goto link (non-state, non-opportunity-manager)
  res.portalUrl =
    urls.find((u) => /app\.buildingconnected\.com\/rfps\/[^/]+\/bid/i.test(u)) ||
    urls.find(
      (u) =>
        /app\.buildingconnected\.com\/goto\//i.test(u) &&
        !/\?state=(?:BIDDING|NOT_BIDDING|UNDECIDED)/i.test(u)
    ) ||
    urls.find((u) => /app\.buildingconnected\.com\/projects\//i.test(u)) ||
    null;

  return res;
}

function parseProcore(
  senderName: string,
  subject: string,
  text: string,
  urls: string[]
): PlatformParseResult {
  const res = emptyResult('Procore');
  const normText = text.replace(/\*/g, '').replace(/\r/g, '');
  const lower = `${subject}\n${normText}`.toLowerCase();

  // Category detection
  if (/schedule of values|for this commitment/i.test(lower)) {
    res.suggestedSticker = 'Won';
    res.reasoning = 'Procore Commitment / Schedule of Values request (awarded contract).';
  } else if (/reminder to submit your bid|bid due in about/i.test(lower)) {
    res.suggestedSticker = 'Date Reminder';
    res.reasoning = 'Procore automated bid deadline reminder.';
  } else if (/pre-bid rfi|addendum|scheduled site visit|has a message regarding/i.test(lower)) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'Procore project message / RFI / addendum notification.';
  } else if (/invitation to bid|invited you to bid/i.test(lower)) {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'Procore Invitation to Bid.';
  } else {
    res.suggestedSticker = 'General';
    res.reasoning = 'Procore correspondence.';
  }

  // Project Name
  const projMatch =
    normText.match(/\bProject\s+Name\s*\n+([^\n]+)/i) ||
    normText.match(/REGARDING\s+THE\s+PROJECT\s+([^\n=]+)/i) ||
    normText.match(/\bPROJECT:\s*([^\n]+)/i) ||
    normText.match(/invited you to bid on project\s+([^\n(]+)/i);
  if (projMatch) {
    res.projectName = projMatch[1].trim();
  } else {
    const pkgMatch = normText.match(/\bBid\s+Package\s+Name\s*\n+([^\n]+)/i);
    if (pkgMatch) res.projectName = pkgMatch[1].trim();
  }

  // Due date & time
  const dueMatch = normText.match(/\bBID\s*DUE(?:\s+in\s+about\s+[^:]+)?:\s*([^\n]+)/i);
  if (dueMatch) {
    const dt = extractDateAndTime(dueMatch[1]);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  // Client / GC details
  const fromMsgMatch = normText.match(
    /([A-Z][A-Za-z .'-]+?)\s+FROM\s+([A-Z][A-Za-z0-9 .,&'-]+?)\s+HAS A MESSAGE/i
  );
  if (fromMsgMatch) {
    res.contactName = fromMsgMatch[1].trim();
    if (!/main office/i.test(fromMsgMatch[2])) {
      res.clientCompany = fromMsgMatch[2].trim();
    }
  }

  if (senderName) {
    const sMatch = senderName.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (sMatch) {
      res.contactName = res.contactName || sMatch[1].trim();
      res.clientCompany = res.clientCompany || sMatch[2].trim();
    } else if (!res.clientCompany) {
      res.clientCompany = senderName.trim();
    }
  }

  const clientLine = normText.match(
    /Client\s+Details\s*\n+([^\n-]+?)\s*-\s*([^\s\n]+@[^\s\n]+)/i
  );
  if (clientLine) {
    res.contactName = clientLine[1].trim();
    res.contactEmail = clientLine[2].trim();
  }
  const mobileMatch = normText.match(/\bMobile:\s*([^\n]+)/i);
  if (mobileMatch) res.contactPhone = mobileMatch[1].trim();

  // Address block
  const addrMatch = normText.match(/\bAddress:\s*\n+([^\n]+(?:\n[^\n,]+,\s*[A-Za-z]{2}(?:\s+\d{5})?)?)/i);
  if (addrMatch) {
    const parsedAddr = parseAddressParts(addrMatch[1]);
    res.addressStreet = parsedAddr.street;
    res.addressCity = parsedAddr.city;
    res.addressState = parsedAddr.state;
    res.addressZip = parsedAddr.zip;
  }

  // Scope summary from Bid Form Name
  const formMatch = normText.match(/\bBid\s+Form\s+Name\s*\n+([^\n]+)/i);
  if (formMatch) {
    res.scopeSummary = formMatch[1].trim();
  }

  // Portal & Download links
  res.portalUrl =
    urls.find((u) => /procore\.com\/.*route_to_bid_sheet/i.test(u)) ||
    urls.find((u) => /procore\.com\/\d+\//i.test(u) && !/download_zip/i.test(u)) ||
    null;

  res.downloadUrl =
    urls.find((u) => /streaming\.procoretech\.com\/download/i.test(u)) ||
    urls.find((u) => /procore\.com\/.*download_zip/i.test(u)) ||
    null;

  return res;
}

function parseSmartBid(
  senderName: string,
  senderEmail: string,
  subject: string,
  text: string,
  urls: string[]
): PlatformParseResult {
  const res = emptyResult('SmartBid');
  const normText = text.replace(/\r/g, '');
  const cleanText = normText.replace(/\*/g, '');

  // Category detection
  if (/\baddendum\b/i.test(subject) || /\bAddendum\s+Notice\b/i.test(cleanText)) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'SmartBid / ConstructConnect Addendum Notice.';
  } else if (/\breminder\b/i.test(subject) || /\bBid\s+Reminder\b/i.test(cleanText)) {
    res.suggestedSticker = 'Date Reminder';
    res.reasoning = 'SmartBid bid deadline reminder.';
  } else if (
    /\binvitation to bid\b/i.test(cleanText) ||
    /\bwe are inviting your company\b/i.test(cleanText) ||
    /\bwas invited to bid\b/i.test(cleanText)
  ) {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'SmartBid Invitation to Bid.';
  } else {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'SmartBid project notification.';
  }

  // Project Title (handles markdown stars like "*Title:* \n Lasting Change Renovation")
  const titleMatch =
    normText.match(/\*?Title:\*?\s*(?:\n+\s*|\s+)([^\n*]+)/i) ||
    cleanText.match(/\bProject\s+Name:\s*([^\n]+)/i);
  if (titleMatch) {
    res.projectName = titleMatch[1].replace(/\s+Location:.*$/i, '').trim();
  }

  // Project Location (strictly match Location:, NOT Partition Plus's Address:)
  const locMatch = cleanText.match(/\bLocation:\s*\n*\s*([^\n]+)/i);
  if (locMatch) {
    const parsedLoc = parseAddressParts(locMatch[1]);
    res.addressStreet = parsedLoc.street;
    res.addressCity = parsedLoc.city;
    res.addressState = parsedLoc.state;
    res.addressZip = parsedLoc.zip;
  }

  // Bid Due Date
  const dueMatch = cleanText.match(/\bBid\s*Due\s*Date:\s*\n*\s*([^\n]+)/i);
  if (dueMatch) {
    const dt = extractDateAndTime(dueMatch[1]);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  // GC Company
  const gcMatch =
    cleanText.match(/Thank you for bidding with\s+([^\n.!]+)/i) ||
    cleanText.match(/^\s*([A-Za-z0-9 &+.,'-]+?)\s+Project\s+Notification/im);
  if (gcMatch) {
    res.clientCompany = gcMatch[1].trim();
  } else if (senderEmail && !/smartbidnet|constructconnect/i.test(senderEmail)) {
    const domain = senderEmail.split('@')[1]?.split('.')[0];
    if (domain) res.clientCompany = domain;
  }

  // Contact Info
  const contactBlockMatch = cleanText.match(/\bContact:\s*\n*\s*([^\n]+)/i);
  if (contactBlockMatch) {
    const line = contactBlockMatch[1];
    const nameOnly = line.split(/\bPhone:|\bEmail:|\bFax:/i)[0]?.trim();
    if (nameOnly) res.contactName = nameOnly;
  }
  const fromBlockMatch = cleanText.match(/\bFrom:\s*([^\n]+)/i);
  if (!res.contactName && fromBlockMatch) {
    res.contactName = fromBlockMatch[1].trim();
  } else if (!res.contactName && senderName) {
    res.contactName = senderName.trim();
  }

  for (const pm of cleanText.matchAll(/\bPhone:\s*\n*\s*(\+?[\d(). -]{7,}(?:\s*x\d+)?)/gi)) {
    const p = pm[1].trim();
    const digits = p.replace(/\D/g, '');
    // Skip Partition Plus's own office number (410-879-6200)
    if (digits.startsWith('4108796200')) continue;
    res.contactPhone = p;
    break;
  }

  const emailMatch = cleanText.match(/\bEmail:\s*\n*\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
  if (emailMatch) res.contactEmail = emailMatch[1].trim();

  // Scope
  const scopeMatch = cleanText.match(/PLEASE\s+PROVIDE\s+PRICING\s+FOR:\s*([^\n]+)/i);
  if (scopeMatch) res.scopeSummary = scopeMatch[1].trim();

  // Access Key & Portal Link
  const keyMatch = cleanText.match(/enter the access key:\s*([A-Za-z0-9]+)/i);
  if (keyMatch) res.accessKey = keyMatch[1].trim();

  res.portalUrl =
    urls.find((u) => /smartbidnet\.com\/Main\/Login\.aspx.*st=105/i.test(u)) ||
    urls.find((u) => /smartbidnet\.com\/External\/ViewOnDigitalBidBoard\.aspx/i.test(u)) ||
    urls.find((u) => /smartbidnet\.com\/Main\/Login\.aspx.*st=101/i.test(u)) ||
    urls.find((u) => /smartbidnet\.com\/[A-Za-z0-9]{3,10}(?:\?|$)/i.test(u)) ||
    null;

  return res;
}

export function parsePlatformEmail(input: {
  senderEmail?: string | null;
  senderName?: string | null;
  subject?: string | null;
  bodyText?: string | null;
  bodyHtml?: string | null;
}): PlatformParseResult {
  const senderEmail = (input.senderEmail || '').trim().toLowerCase();
  const senderName = decodeEntities(input.senderName || '').trim();
  const subject = decodeEntities(input.subject || '').trim();
  const rawHtml = input.bodyHtml || '';
  const text =
    (input.bodyText && input.bodyText.trim().length > 20
      ? decodeEntities(input.bodyText)
      : htmlToPlainLines(rawHtml)) || '';
  const urls = extractUrls(text, rawHtml);

  const combined = `${senderEmail}\n${senderName}\n${subject}\n${text.slice(0, 2500)}`.toLowerCase();

  if (
    senderEmail.includes('tradetapp.com') ||
    combined.includes('tradetapp') ||
    /has invited you to qualify/i.test(subject)
  ) {
    return parseTradeTapp(senderName, subject, text, urls);
  }

  if (
    senderEmail.includes('buildingconnected.com') ||
    combined.includes('app.buildingconnected.com') ||
    combined.includes('buildingconnected')
  ) {
    return parseBuildingConnected(senderName, subject, text, urls);
  }

  if (
    senderEmail.includes('procoretech.com') ||
    senderEmail.includes('procore.com') ||
    combined.includes('procore.com') ||
    combined.includes('sent from procore')
  ) {
    return parseProcore(senderName, subject, text, urls);
  }

  if (
    senderEmail.includes('smartbid') ||
    senderEmail.includes('constructconnect') ||
    combined.includes('smartbidnet.com') ||
    combined.includes('constructconnect')
  ) {
    return parseSmartBid(senderName, senderEmail, subject, text, urls);
  }

  return emptyResult(null);
}
