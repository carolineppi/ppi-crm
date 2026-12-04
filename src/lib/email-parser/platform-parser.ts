import { getYearFromIsoOrDate, normalizeDateToYyyyMmDd } from '@/lib/date-utils';

export type PlatformName =
  | 'BuildingConnected'
  | 'TradeTapp'
  | 'Procore'
  | 'SmartBid'
  | 'PipelineSuite'
  | 'Pantera'
  | 'Downtobid'
  | 'ReproConnect'
  | null;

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

function extractDateAndTime(
  raw: string | null | undefined,
  fallbackYear?: number
): {
  date: string | null;
  time: string | null;
} {
  if (!raw) return { date: null, time: null };
  const clean = decodeEntities(raw)
    .replace(/\*/g, '')
    .replace(/(\d{1,2}\/\d{1,2}\/\d{2,4})\s*\/\s*/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
  const timeMatch = clean.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM))\b/i);
  const time = timeMatch ? timeMatch[1].toUpperCase().replace(/\s+/, ' ') : null;

  const datePart = clean
    .replace(/\b(?:at|by)\s+(?:\d{1,2}:\d{2}\s*(?:AM|PM)|EOD|noon)\b.*$/i, '')
    .replace(/\b\d{1,2}:\d{2}\s*(?:AM|PM)\b.*$/i, '')
    .replace(/\([A-Z]{2,4}\)\s*$/i, '')
    .replace(/\b(?:Eastern|Central|Mountain|Pacific|EST|EDT|CST|CDT|PST|PDT)\b/gi, '')
    .trim();

  const date =
    normalizeDateToYyyyMmDd(datePart, fallbackYear) ||
    normalizeDateToYyyyMmDd(clean, fallbackYear);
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
  urls: string[],
  fallbackYear?: number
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
    const dt = extractDateAndTime(dueMatch[1], fallbackYear);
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
  urls: string[],
  fallbackYear?: number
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
    const dt = extractDateAndTime(dueMatch[1], fallbackYear);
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
  urls: string[],
  fallbackYear?: number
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
    const dt = extractDateAndTime(dueMatch[1], fallbackYear);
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

function parsePipelineSuite(
  senderName: string,
  senderEmail: string,
  subject: string,
  text: string,
  urls: string[],
  fallbackYear?: number
): PlatformParseResult {
  const res = emptyResult('PipelineSuite');
  const cleanSubject = subject.replace(/^(?:(?:fwd?|re)\s*:\s*)+/i, '').trim();
  const normText = text.replace(/\r/g, '');
  const cleanText = normText.replace(/\*/g, '');

  // Detect PipelineSuite portal login / project URLs (exclude footer PreconSuite marketing link)
  const footerPreconMatch = cleanText.match(
    /Powered By PreconSuite[\s\S]{0,120}?(https?:\/\/[^\s<>)"']+)/i
  );
  const footerPreconUrl = footerPreconMatch?.[1]?.trim() || null;

  const loginAtMatch = cleanText.match(/\bLogin\s+at\s+(https?:\/\/[^\s<>)"']+)/i);
  res.portalUrl =
    loginAtMatch?.[1]?.trim() ||
    urls.find((u) => /\.pipelinesuite\.com\/ehPipelineSubs\/dspOpenProject\//i.test(u)) ||
    urls.find((u) => /\.pipelinesuite\.com\/ehPipelineSubs\/login\/.*\/r\/1\b/i.test(u)) ||
    urls.find((u) => /\.pipelinesuite\.com\/ehPipelineSubs\/login\//i.test(u)) ||
    urls.find(
      (u) =>
        /go\.pipelinesuite\.com\/ls\/click/i.test(u) &&
        (!footerPreconUrl || u !== footerPreconUrl)
    ) ||
    null;

  // Access / Security Key (plus Project ID fallback check)
  const secKeyMatch = cleanText.match(/\bSecurity\s*Key:\s*([^\s\n<]+)/i);
  if (secKeyMatch) {
    res.accessKey = secKeyMatch[1].trim();
  }

  // Category detection
  if (
    /\b(?:addend(?:um|a)|rfi|clarification|unit\s*pric|plans?\s+updated)\b/i.test(cleanSubject) ||
    /\bAddendum\s+\d+\s+has\s+been\s+issued\b/i.test(cleanText)
  ) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'PipelineSuite project addendum / RFI / notice.';
  } else if (
    /\b(?:bid\s*reminder|reminder|due\s*soon|bid\s*extension|postponed)\b/i.test(cleanSubject) ||
    /\bReminder:\s*Bids are due soon\b/i.test(cleanText)
  ) {
    res.suggestedSticker = 'Date Reminder';
    res.reasoning = 'PipelineSuite bid due reminder.';
  } else if (/\b(?:awarded|you\s+won)\b/i.test(cleanSubject)) {
    res.suggestedSticker = 'Won';
    res.reasoning = 'PipelineSuite bid award notice.';
  } else if (/\b(?:not\s+awarded|bid\s+results|lost|unsuccessful)\b/i.test(cleanSubject)) {
    res.suggestedSticker = 'Lost';
    res.reasoning = 'PipelineSuite bid outcome notice.';
  } else if (
    /\b(?:invitation\s+to\s+bid|response\s+needed)\b/i.test(cleanSubject) ||
    /\bYou\s+have\s+been\s+invited\s+to\s+bid\b/i.test(cleanText) ||
    /\bINVITATION\s+TO\s+BID\b/i.test(cleanText) ||
    /\baccepting\s+bids?\s+for\b/i.test(cleanText)
  ) {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'PipelineSuite Invitation to Bid.';
  } else {
    res.suggestedSticker = 'General';
    res.reasoning = 'PipelineSuite project notification.';
  }

  // Project Name: structured "Project:" line before Address / Bid Due, then subject fallback
  const projMatch = cleanText.match(
    /\bProject:\s*([^\n]+?)(?=\s*(?:\n|\bAddress:|\bBid\s*(?:Due|Date):|$))/i
  );
  if (projMatch) {
    res.projectName = projMatch[1].trim();
  } else if (cleanSubject) {
    const stripped = cleanSubject
      .replace(/^:\s*/, '')
      .replace(/^(?:INVITATION TO BID(?:\s*-\s*RESPONSE NEEDED)?|Bid Reminder|Notice of Addendum[^:]*|Addendum[^:]*|RFI[^:]*|Unit Prices)\s*[-:]\s*/i, '')
      .trim();
    if (stripped) res.projectName = stripped;
  }

  // Structured Project Address (never Partition Plus "To:" or GC footer address)
  const addrBlockMatch = cleanText.match(
    /\bAddress:\s*([\s\S]*?)(?=\n?\s*(?:Bid\s*(?:Due|Date):|Bids\s+are\s+due|Site\s+Meeting:|---------------------|Summary:|Scope:|$))/i
  );
  if (addrBlockMatch) {
    const rawAddr = addrBlockMatch[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && l !== ',')
      .join(', ');
    if (rawAddr) {
      const parsedAddr = parseAddressParts(rawAddr);
      res.addressStreet = parsedAddr.street;
      res.addressCity = parsedAddr.city;
      res.addressState = parsedAddr.state;
      res.addressZip = parsedAddr.zip;
    }
  } else {
    // Natural-language fallback (e.g. "in Fort Indiantown, PA")
    const cityStateMatch = cleanText.match(/\bin\s+([A-Z][A-Za-z .'-]+),\s*([A-Z]{2})\b/);
    if (cityStateMatch) {
      res.addressCity = cityStateMatch[1].trim();
      res.addressState = normalizeState(cityStateMatch[2]);
    }
  }

  // Bid Due Date & Time
  const dueMatch =
    cleanText.match(/\bBid\s*(?:Due|Date):\s*([^\n]+)/i) ||
    cleanText.match(/\bBids\s+are\s+due\s+by:\s*([^\n]+)/i);
  if (dueMatch) {
    const dt = extractDateAndTime(dueMatch[1], fallbackYear);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  // Scope: prefer invited trade code lines (e.g. "10622: #622-Toil Comp. & Cubicles")
  const tradeLines = Array.from(
    cleanText.matchAll(/^[ \t]*(\d{4,6}(?:\.\d+)?:\s*[^\n]+)$/gm)
  )
    .map((m) => m[1].trim())
    .slice(0, 6);
  if (tradeLines.length > 0) {
    res.scopeSummary = tradeLines.join('; ');
  } else {
    const descMatch = cleanText.match(/Description\s+of\s+Project:\s*\n+([^\n]+)/i);
    if (descMatch) {
      res.scopeSummary = descMatch[1].trim().slice(0, 400);
    } else {
      const scopeMatch = cleanText.match(
        /\bScope:\s*\n+([\s\S]{10,450}?)(?=\n+\s*(?:WE ARE REQUESTING|Plans:|Other Info:|---------------------|$))/i
      );
      if (scopeMatch) {
        const cleanScope = scopeMatch[1].replace(/\s+/g, ' ').trim();
        if (cleanScope && !/MsoNormalTable/i.test(cleanScope)) {
          res.scopeSummary = cleanScope.slice(0, 400);
        }
      }
    }
  }

  // GC Company & Contact details from footer signature block
  const footerSigMatch = cleanText.match(
    /(?:Security\s*Key:[^\n]+\n[\s\S]{0,80}?-{5,}\s*\n+|Login\s+at[^\n]+\n[\s\S]{0,120}?-{5,}\s*\n+)([\s\S]{5,350}?)\n\s*-{5,}\s*\n+\s*To\s+unsubscribe/i
  );
  if (footerSigMatch) {
    const footerLines = footerSigMatch[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && l !== ',');
    const phoneLine = footerLines.find((l) => /^P:\s*/i.test(l));
    if (phoneLine) {
      const ph = phoneLine.replace(/^P:\s*/i, '').trim();
      if (ph && !ph.replace(/\D/g, '').startsWith('4108796200')) {
        res.contactPhone = ph;
      }
    }
    const nonMetaLines = footerLines.filter(
      (l) => !/^(?:P:|F:)/i.test(l)
    );
    if (nonMetaLines[0]) res.clientCompany = nonMetaLines[0];
    if (nonMetaLines[1] && !/\d{4,}/.test(nonMetaLines[1])) {
      res.contactName = nonMetaLines[1];
    }
  }

  // Top banner fallback for GC Company
  if (!res.clientCompany) {
    const firstNonEmpty = cleanText
      .split('\n')
      .map((l) => l.trim())
      .find(
        (l) =>
          l.length > 2 &&
          !/^(?:Good\s+(?:morning|afternoon)|Hi\b|-{3,}|To:|Forwarded)/i.test(l)
      );
    if (
      firstNonEmpty &&
      firstNonEmpty.length < 90 &&
      /(?:Inc\.?|LLC|Co\.?|Corp\.?|Construction|Contracting|Builders|Group)/i.test(firstNonEmpty)
    ) {
      res.clientCompany = firstNonEmpty;
    }
  }

  // Pipe-delimited personal signature fallback ("Nick Yinger | Estimator | eciConstruction")
  const pipeSigMatch = cleanText.match(
    /([A-Z][A-Za-z .'-]{2,40})\s*\|\s*[^|\n]{2,40}\|\s*([^\n|\[]+)/
  );
  if (pipeSigMatch) {
    if (!res.contactName) res.contactName = pipeSigMatch[1].trim();
    if (!res.clientCompany) res.clientCompany = pipeSigMatch[2].trim();
  }

  // Estimator block extension/phone fallback matching sender name
  if (senderName && !res.contactName) res.contactName = senderName;
  if (!res.contactPhone) {
    const estPhoneMatch = cleanText.match(
      /\b(?:Phone|p):\s*(\+?[\d(). -]{7,}(?:\s*(?:Ext\.?|x)\s*\d+)?)/i
    );
    if (estPhoneMatch) {
      const p = estPhoneMatch[1].trim();
      if (!p.replace(/\D/g, '').startsWith('4108796200')) res.contactPhone = p;
    }
  }

  if (senderEmail && !/pipelinesuite|preconsuite/i.test(senderEmail)) {
    res.contactEmail = senderEmail;
  }

  return res;
}

function parsePantera(
  senderName: string,
  senderEmail: string,
  subject: string,
  text: string,
  urls: string[],
  fallbackYear?: number
): PlatformParseResult {
  const res = emptyResult('Pantera');
  const cleanSubject = subject.replace(/^(?:(?:fwd?|re)\s*:\s*)+/i, '').trim();
  const normText = text.replace(/\r/g, '');
  const cleanText = normText.replace(/\*/g, '');
  const compactLines = cleanText
    .split('\n')
    .map((l) => l.replace(/\u00a0/g, ' ').trim())
    .filter(Boolean);
  const compactText = compactLines.join('\n');

  // Portal, File Share Download, and Access Key
  const projectAccessUrl =
    urls.find((u) => /accesskey=[A-Za-z0-9]+#projects\/\d+/i.test(u) && !/response=/i.test(u)) ||
    null;
  const responseAccessUrl = urls.find((u) => /accesskey=[A-Za-z0-9]+#projects\/\d+/i.test(u)) || null;
  const strippedResponseUrl = responseAccessUrl
    ? responseAccessUrl.replace(/\/\?response=[^&#]+/i, '')
    : null;
  const fileShareUrl = urls.find((u) => /#files\/share\/[A-Za-z0-9]+/i.test(u)) || null;

  res.portalUrl =
    projectAccessUrl ||
    strippedResponseUrl ||
    fileShareUrl ||
    urls.find(
      (u) =>
        /(?:plans\.com|panteratools\.com)/i.test(u) &&
        !/\/(?:optout|images|portals)\b/i.test(u) &&
        !/\.(?:png|jpg|jpeg|gif)$/i.test(u)
    ) ||
    null;
  res.downloadUrl = fileShareUrl;

  const keyMatch =
    compactText.match(/\bAccess\s+Key:\s*([A-Za-z0-9]+)/i) ||
    (projectAccessUrl || responseAccessUrl || '').match(/[?&]accesskey=([A-Za-z0-9]+)/i);
  if (keyMatch) res.accessKey = keyMatch[1].trim();

  // Category detection
  const lowerSubj = cleanSubject.toLowerCase();
  if (/\b(?:unsuccessful|not awarded|lost|declined)\b/i.test(lowerSubj)) {
    res.suggestedSticker = 'Lost';
    res.reasoning = 'Pantera Tools / PlanRoom bid status / unsuccessful notification.';
  } else if (/\b(?:awarded project|you won|contract awarded)\b/i.test(lowerSubj)) {
    res.suggestedSticker = 'Won';
    res.reasoning = 'Pantera Tools / PlanRoom awarded project notification.';
  } else if (
    /\b(?:addend(?:um|a)|rfi|clarification|unit\s+rates?|site\s+photos?|existing\s+site|bid\s+status)\b/i.test(
      lowerSubj
    )
  ) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'Pantera Tools / PlanRoom addendum, RFI, or project document update.';
  } else if (
    /\b(?:bid\s+reminder|reminder:|bid\s+extension|checking\s+in|bids\s+due)\b/i.test(lowerSubj) ||
    /^BID REMINDER$/im.test(compactText)
  ) {
    res.suggestedSticker = 'Date Reminder';
    res.reasoning = 'Pantera Tools / PlanRoom bid due reminder / extension.';
  } else if (/\bproject\s+message\b/i.test(lowerSubj) || /^PROJECT MESSAGE$/im.test(compactText)) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'Pantera Tools / PlanRoom project message.';
  } else if (
    /\b(?:invitation to bid|bid invite|bid invitation|request for proposal|rfp)\b/i.test(
      lowerSubj
    ) ||
    /^(?:INVITATION TO BID|BID ANNOUNCEMENT)$/im.test(compactText)
  ) {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'Pantera Tools / PlanRoom Invitation to Bid.';
  } else {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'Pantera Tools / PlanRoom project notification.';
  }

  // Project Name & Address blocks
  const classicProjectBlock = compactText.match(
    /^PROJECT:\n([\s\S]{3,300}?)(?=\n(?:DESCRIPTION:|Project Description:|BID DATE:|Subcontractor Bid Due:|SCHEDULE:|RFI'S DUE:|Note:|ACCEPT|DECLINE|To access plans|$))/im
  );
  const modernProjectBlock = compactText.match(
    /^Project\/Location:\n([\s\S]{3,300}?)(?=\n(?:Project Description:|DESCRIPTION:|Subcontractor Bid Due:|BID DATE:|Bid Coordinator:|NOTE:|SUBMIT BID|$))/im
  );
  const namedProjectMatch = compactText.match(/^PROJECT NAME:\n([^\n]+)/im);
  const namedLocationBlock = compactText.match(
    /^PROJECT LOCATION:\n([\s\S]{3,200}?)(?=\n(?:PROJECT DESCRIPTION:|DESCRIPTION:|BID DATE:|Subcontractor|$))/im
  );

  if (classicProjectBlock || modernProjectBlock) {
    const blockLines = (classicProjectBlock?.[1] || modernProjectBlock?.[1] || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (blockLines[0]) res.projectName = blockLines[0];
    if (blockLines.length >= 2) {
      const parsedAddr = parseAddressParts(blockLines.slice(1).join(', '));
      res.addressStreet = parsedAddr.street;
      res.addressCity = parsedAddr.city;
      res.addressState = parsedAddr.state;
      res.addressZip = parsedAddr.zip;
    }
  } else if (namedProjectMatch) {
    res.projectName = namedProjectMatch[1].trim();
    if (namedLocationBlock) {
      const locLines = namedLocationBlock[1]
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const parsedAddr = parseAddressParts(locLines.join(', '));
      res.addressStreet = parsedAddr.street;
      res.addressCity = parsedAddr.city;
      res.addressState = parsedAddr.state;
      res.addressZip = parsedAddr.zip;
    }
  }

  // Forwarded Doyle / markdown style "*Project Location:*" fallback
  if (!res.addressStreet && !res.addressCity) {
    const inlineLocMatch = compactText.match(/^(?:\*?\s*)?Project Location:\s*([^\n]+)/im);
    if (inlineLocMatch) {
      const parsedAddr = parseAddressParts(inlineLocMatch[1]);
      res.addressStreet = parsedAddr.street;
      res.addressCity = parsedAddr.city;
      res.addressState = parsedAddr.state;
      res.addressZip = parsedAddr.zip;
    }
  }

  // Subject fallback for Project Name + GC Company extraction
  // 1) "Invitation to Bid from <Company> for <Project>"
  const fromForMatch = cleanSubject.match(
    /^(?:Invitation to Bid|Bid Reminder|RFI Notification|Project Message|Awarded Project Notification|!![^!]+!!\s*[^f]*)\s*from\s+(.+?)\s+for\s+(.+)$/i
  );
  // 2) "<Project> - Invitation to Bid from <Company>"
  const projFromMatch = cleanSubject.match(
    /^(.+?)\s+-\s+(?:Invitation to Bid|Bid Reminder|Addendum Notification|RFI Responses|Project Message)\s+from\s+([^|]+?)(?:\s*\|\||$)/i
  );
  // 3) "Doyle Construction (ITB) - <Project>"
  const doyleSubjMatch = cleanSubject.match(/^Doyle(?:\s+Construction)?\s+\([^)]+\)\s*-\s*(.+)$/i);
  // 4) "<Banner> - <Project> - from <Company>"
  const fromTailMatch = cleanSubject.match(/^.+?-\s*(.+?)\s*-\s*from\s+([^|\n]+)$/i);

  if (fromForMatch) {
    if (!res.clientCompany) res.clientCompany = fromForMatch[1].trim();
    if (!res.projectName) res.projectName = fromForMatch[2].trim();
  } else if (projFromMatch) {
    if (!res.projectName) res.projectName = projFromMatch[1].trim();
    if (!res.clientCompany) res.clientCompany = projFromMatch[2].trim();
  } else if (doyleSubjMatch) {
    res.clientCompany = 'Doyle Construction Company';
    if (!res.projectName) res.projectName = doyleSubjMatch[1].trim();
  } else if (fromTailMatch) {
    if (!res.projectName) res.projectName = fromTailMatch[1].trim();
    if (!res.clientCompany) res.clientCompany = fromTailMatch[2].trim();
  }

  // Natural sentence location / project fallback ("invites you to collaborate with us on the X project in City, ST")
  if (!res.projectName) {
    const collabMatch = compactText.match(
      /collaborate with us on the\s+([^\n]+?)\s+project(?:\s+in\s+([A-Z][A-Za-z .'-]+,\s*[A-Z]{2}))?/i
    );
    if (collabMatch) {
      res.projectName = collabMatch[1].trim();
      if (!res.addressCity && collabMatch[2]) {
        const parsedAddr = parseAddressParts(collabMatch[2]);
        res.addressCity = parsedAddr.city;
        res.addressState = parsedAddr.state;
      }
    }
  }

  // Bid Due Date & Time
  const dueMatch =
    compactText.match(/^(?:SUBCONTRACTOR\s+)?BID\s*DATE:\n([^\n]+)/im) ||
    compactText.match(/^Subcontractor Bid Due:\n([^\n]+)/im) ||
    compactText.match(/^Bid Date:\s*([^\n]+)/im) ||
    compactText.match(/bid due date of\s+(\d{1,2}\/\d{1,2}\/\d{2,4})[^\n]*(?:no later than\s+(\d{1,2}:\d{2}\s*(?:AM|PM)))?/i) ||
    compactText.match(/SUBCONTRACTOR BIDS DUE NO LATER THAN\s+([^\n.]+)/i);
  if (dueMatch) {
    const combinedDue = dueMatch[2] ? `${dueMatch[1]} ${dueMatch[2]}` : dueMatch[1];
    const dt = extractDateAndTime(combinedDue, fallbackYear);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  // Scope / Description
  const descMatch = compactText.match(
    /^(?:DESCRIPTION|Project Description):\n([\s\S]{10,450}?)(?=\n(?:BID DATE:|Subcontractor Bid Due:|SCHEDULE:|RFI'S DUE:|Bid Coordinator:|To access plans|$))/im
  );
  if (descMatch) {
    res.scopeSummary = descMatch[1].replace(/\n+/g, '; ').trim().slice(0, 400);
  }

  // Contact Name, Email, Phone
  const coordMatch = compactText.match(/^Bid Coordinator:\n([^\n]+)/im);
  if (coordMatch) {
    const parts = coordMatch[1].split(/\s+-\s+/).map((p) => p.trim());
    if (parts[0]) res.contactName = parts[0];
    const emailPart = parts.find((p) => p.includes('@'));
    if (emailPart) res.contactEmail = emailPart;
    const phonePart = parts.find((p) => /\d{3}[-.\s)]\d{3}[-.\s]\d{4}/.test(p));
    if (phonePart && !phonePart.replace(/\D/g, '').startsWith('4108796200')) {
      res.contactPhone = phonePart;
    }
  }

  const fromBlock = compactText.match(/^FROM:\n([\s\S]{2,200}?)(?=\n(?:You have been invited|Team,|Please ensure|$))/im);
  if (fromBlock && !res.contactName) {
    const lines = fromBlock[1]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const emailLine = lines.find((l) => l.includes('@') && !/partitionplus\.com/i.test(l));
    if (emailLine && !res.contactEmail) res.contactEmail = emailLine;
    const phoneLine = lines.find((l) => /\d{3}[-.\s)]\d{3}[-.\s]\d{4}/.test(l));
    if (phoneLine && !res.contactPhone && !phoneLine.replace(/\D/g, '').startsWith('4108796200')) {
      res.contactPhone = phoneLine.replace(/^P:\s*/i, '').trim();
    }
    const nameCandidate = lines.find(
      (l) => !l.includes('@') && !/^(?:P:|F:)/i.test(l) && !/partitionplus|jmac|estimating/i.test(l)
    );
    if (nameCandidate) res.contactName = nameCandidate;
  }

  if (!res.contactName && senderName && !/\.(?:com|net|org)$/i.test(senderName)) {
    res.contactName = senderName;
  }
  if (!res.contactEmail && senderEmail) {
    res.contactEmail = senderEmail;
  }

  // Fallback GC company from body intro or sender domain
  if (!res.clientCompany) {
    const bodyGcMatch = compactText.match(
      /^([A-Z][A-Za-z0-9 &.,'-]+?)\s+(?:invites you to|is bidding on)/im
    );
    if (bodyGcMatch) {
      res.clientCompany = bodyGcMatch[1].trim();
    } else if (senderEmail) {
      const dom = senderEmail.split('@')[1]?.split('.')[0];
      if (dom) res.clientCompany = dom;
    }
  }

  return res;
}

function parseDowntobid(
  senderName: string,
  senderEmail: string,
  subject: string,
  text: string,
  urls: string[],
  fallbackYear?: number
): PlatformParseResult {
  const res = emptyResult('Downtobid');
  const cleanSubject = subject.replace(/^(?:(?:fwd?|re)\s*:\s*)+/i, '').trim();
  const normText = text.replace(/\r/g, '');
  const compactLines = normText
    .split('\n')
    .map((l) => l.replace(/^\s*\*\s*/, '').trim())
    .filter(Boolean);
  const compactText = compactLines.join('\n');

  // Portal URL: planroom link (exclude decision=email_not_bidding, unsubscribe, our-story)
  res.portalUrl =
    urls.find(
      (u) =>
        /downtobid\.com\/planroom\/[^/\s?]+(?:\/revisions)?/i.test(u) &&
        !/decision=email_not_bidding/i.test(u)
    ) || null;

  // Category detection
  const lowerSubj = cleanSubject.toLowerCase();
  if (
    /\b(?:addend(?:um|a)|rfi|pennsylvania act 101|senate bill|important notice)\b/i.test(lowerSubj) ||
    /\/revisions\b/i.test(res.portalUrl || '')
  ) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'Downtobid project addendum / notice / planroom update.';
  } else if (/\b(?:reminder|due\s+\d)\b/i.test(lowerSubj) || /^Reminder that the /i.test(compactText)) {
    res.suggestedSticker = 'Date Reminder';
    res.reasoning = 'Downtobid bid deadline reminder.';
  } else if (/\b- itb -|invitation/i.test(lowerSubj) || /extend an invitation/i.test(compactText)) {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'Downtobid Invitation to Bid.';
  } else {
    res.suggestedSticker = 'General';
    res.reasoning = 'Downtobid project correspondence.';
  }

  // Project Name & Address
  const bulletNameMatch = compactText.match(/^Name:\s*([^\n]+)/im);
  const locMatch = compactText.match(/^Location:\s*([^\n]+)/im);
  const scopePkgMatch = compactText.match(/^-\s*([^:\n]+?packages?)$/im) || compactText.match(/^Scope:\s*([^\n]+)/im);
  const dueMatch = compactText.match(/^Due Date:\s*([^\n]+)/im);

  if (bulletNameMatch) {
    res.projectName = bulletNameMatch[1].trim();
  } else {
    // Card-style header right after "Downtobid" logo line: Project Title / Address / Scope:
    const cardMatch = compactText.match(
      /Downtobid[^\n]*\n([A-Z0-9][^\n]{2,120})\n([^\n]*,\s*[A-Z]{2}\s*\d{5}[^\n]*)\nScope:\s*([^\n]+)/
    );
    if (cardMatch) {
      res.projectName = cardMatch[1].trim();
      const parsedAddr = parseAddressParts(cardMatch[2]);
      res.addressStreet = parsedAddr.street;
      res.addressCity = parsedAddr.city;
      res.addressState = parsedAddr.state;
      res.addressZip = parsedAddr.zip;
      if (!/all bidding subcontractors/i.test(cardMatch[3])) {
        res.scopeSummary = cardMatch[3].trim();
      }
    }
  }

  if (!res.projectName && cleanSubject) {
    res.projectName = cleanSubject
      .replace(/\s+-\s+ITB\s+-\s+[^-]+$/i, '')
      .replace(/:\s*(?:Addendum|PENNSYLVANIA ACT 101).*$/i, '')
      .replace(/\s+-\s+DUE\s+[\d/]+.*$/i, '')
      .trim();
  }

  if (locMatch && !res.addressStreet) {
    const parsedAddr = parseAddressParts(locMatch[1]);
    res.addressStreet = parsedAddr.street;
    res.addressCity = parsedAddr.city;
    res.addressState = parsedAddr.state;
    res.addressZip = parsedAddr.zip;
  }

  if (scopePkgMatch && !res.scopeSummary && !/all bidding subcontractors/i.test(scopePkgMatch[1])) {
    res.scopeSummary = scopePkgMatch[1].replace(/\s*,\s*-\s*/g, ', ').replace(/^-\s*/, '').trim();
  }

  if (dueMatch) {
    const dt = extractDateAndTime(dueMatch[1], fallbackYear);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  // Contact & GC Company
  const cleanSender = senderName.replace(/\s*\(via\s+Downtobid\)\s*$/i, '').trim();
  if (cleanSender) res.contactName = cleanSender;

  const companyMatch = compactText.match(
    /^([A-Z][A-Za-z0-9 &.,'-]+(?:Inc\.?|LLC|Corp\.?|Construction|Contracting|Builders))$/m
  );
  if (companyMatch) res.clientCompany = companyMatch[1].trim();

  const phoneMatch = compactText.match(/^(?:P:\s*)?(\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}(?:\s*x\d+)?)$/m);
  if (phoneMatch && !phoneMatch[1].replace(/\D/g, '').startsWith('4108796200')) {
    res.contactPhone = phoneMatch[1].trim();
  }
  if (senderEmail && !/downtobid\.com/i.test(senderEmail)) {
    res.contactEmail = senderEmail;
  }

  return res;
}

function parseReproConnect(
  senderName: string,
  subject: string,
  text: string,
  urls: string[],
  fallbackYear?: number
): PlatformParseResult {
  const res = emptyResult('ReproConnect');
  const cleanSubject = subject.replace(/^(?:(?:fwd?|re)\s*:\s*)+/i, '').trim();
  const cleanText = text.replace(/\r/g, '').replace(/\*/g, '');

  // Portal URL: planroom/go?invite_code=...&email=1 (avoid &u=1 unsubscribe link)
  res.portalUrl =
    urls.find((u) => /invite_code=/i.test(u) && !/[?&]u=1\b/i.test(u)) ||
    urls.find((u) => /planroom\.com/i.test(u) && !/header\.png/i.test(u)) ||
    null;

  // Category detection
  const lower = `${cleanSubject}\n${cleanText}`.toLowerCase();
  if (/\b(?:addend|add\s*#|rfi|asbestos|site photos|ignore site visit)\b/i.test(lower)) {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'ReproConnect / Planroom addendum, RFI, or project update.';
  } else if (/\bbids\s+due|reminder\b/i.test(cleanSubject.toLowerCase())) {
    res.suggestedSticker = 'Date Reminder';
    res.reasoning = 'ReproConnect bid deadline reminder.';
  } else if (/\binvitation to bid|response needed\b/i.test(lower)) {
    res.suggestedSticker = 'ITB';
    res.reasoning = 'ReproConnect Invitation to Bid.';
  } else {
    res.suggestedSticker = 'Addendum / RFI';
    res.reasoning = 'ReproConnect project notification.';
  }

  // Client Company ("From: Mackenzie Contracting" or "From Mackenzie Contracting")
  const fromMatch = cleanText.match(/^From:?\s+([^\n]+)/im);
  if (fromMatch) {
    res.clientCompany = fromMatch[1].trim();
  } else if (senderName) {
    res.clientCompany = senderName.trim();
  }

  // Project Name ("Project: Medstar MMMC Primary Care" or "Project Medstar MMMC")
  const projMatch = cleanText.match(/^Project:?\s+([^\n]+)/im);
  if (projMatch) {
    res.projectName = projMatch[1].trim();
  } else if (
    cleanSubject &&
    !/^(?:invitation to bid|update notification|bids due)/i.test(cleanSubject)
  ) {
    res.projectName = cleanSubject;
  }

  // Address lines below the invite link divider (Subtitle + Street + City, ST)
  const linkBlockMatch = cleanText.match(
    /(?:invite_code=[^\n]+\n(?:-+\n)?|View project online[^\n]*\n(?:https?:\/\/[^\n]+\n)?(?:-+\n)?)\s*([^\n]+)\n([^\n]*\d+[^\n]+)\n([A-Za-z .'-]+,\s*[A-Z]{2}(?:\s+\d{5})?)/i
  );
  if (linkBlockMatch) {
    if (!res.projectName || linkBlockMatch[1].length > res.projectName.length) {
      res.projectName = linkBlockMatch[1].trim();
    }
    const parsedAddr = parseAddressParts(`${linkBlockMatch[2]}, ${linkBlockMatch[3]}`);
    res.addressStreet = parsedAddr.street;
    res.addressCity = parsedAddr.city;
    res.addressState = parsedAddr.state;
    res.addressZip = parsedAddr.zip;
  }

  // Scope of Work
  const scopeMatch = cleanText.match(
    /Scope of Work\s*[–-]\s*([\s\S]{10,450}?)(?=\n\n|\nNote:|\nPM:|\nSend bids to:|$)/i
  );
  if (scopeMatch) {
    res.scopeSummary = scopeMatch[1].replace(/\s+/g, ' ').trim().slice(0, 400);
  }

  // Contact Name & Email
  const pmMatch = cleanText.match(/^PM:\s*([^\n]+)/im);
  if (pmMatch) res.contactName = pmMatch[1].trim();
  const sendBidsMatch = cleanText.match(/Send bids to:\s*([^\s,\n]+@[^\s,\n]+)/i);
  if (sendBidsMatch) res.contactEmail = sendBidsMatch[1].trim();

  // Bid Due Date
  const dueMatch =
    cleanText.match(/^Bids\s*Due:\s*([^\n]+)/im) ||
    cleanText.match(/\bBids\s+due\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+(?:by|at)\s+[^\n.]+)?)/i);
  if (dueMatch) {
    const dt = extractDateAndTime(dueMatch[1], fallbackYear);
    res.bidDueDate = dt.date;
    res.bidDueTime = dt.time;
  }

  return res;
}

export function parsePlatformEmail(input: {
  senderEmail?: string | null;
  senderName?: string | null;
  subject?: string | null;
  bodyText?: string | null;
  bodyHtml?: string | null;
  receivedAt?: string | null;
}): PlatformParseResult {
  const fallbackYear = getYearFromIsoOrDate(input.receivedAt);
  const senderEmail = (input.senderEmail || '').trim().toLowerCase();
  const senderName = decodeEntities(input.senderName || '').trim();
  const subject = decodeEntities(input.subject || '').trim();
  const rawHtml = input.bodyHtml || '';
  const bodyTextRaw = (input.bodyText || '').trim();
  const bodyLooksCssOnly = /^\s*(?:\/\*|@media|body,|\* \{)/i.test(bodyTextRaw);
  const text =
    (rawHtml && (!bodyTextRaw || bodyTextRaw.length <= 20 || bodyLooksCssOnly)
      ? htmlToPlainLines(rawHtml)
      : bodyTextRaw.length > 20
        ? decodeEntities(input.bodyText || '')
        : htmlToPlainLines(rawHtml)) || '';
  const urls = extractUrls(text, rawHtml);

  const combined = `${senderEmail}\n${senderName}\n${subject}\n${text.slice(0, 2500)}`.toLowerCase();
  const fullHaystack = `${combined}\n${text}\n${rawHtml}`.toLowerCase();

  if (
    senderEmail.includes('tradetapp.com') ||
    combined.includes('tradetapp') ||
    /has invited you to qualify/i.test(subject)
  ) {
    return parseTradeTapp(senderName, subject, text, urls);
  }

  if (
    senderEmail.includes('buildingconnected.com') ||
    fullHaystack.includes('app.buildingconnected.com') ||
    fullHaystack.includes('buildingconnected.com') ||
    combined.includes('buildingconnected')
  ) {
    return parseBuildingConnected(senderName, subject, text, urls, fallbackYear);
  }

  if (
    senderEmail.includes('procoretech.com') ||
    senderEmail.includes('procore.com') ||
    fullHaystack.includes('procore.com') ||
    fullHaystack.includes('sent from procore')
  ) {
    return parseProcore(senderName, subject, text, urls, fallbackYear);
  }

  if (
    senderEmail.includes('smartbid') ||
    senderEmail.includes('constructconnect') ||
    fullHaystack.includes('smartbidnet.com') ||
    fullHaystack.includes('constructconnect')
  ) {
    return parseSmartBid(senderName, senderEmail, subject, text, urls, fallbackYear);
  }

  if (
    senderEmail.includes('pipelinesuite.com') ||
    fullHaystack.includes('pipelinesuite.com') ||
    fullHaystack.includes('preconsuite bid management') ||
    fullHaystack.includes('ehpipelinesubs')
  ) {
    return parsePipelineSuite(senderName, senderEmail, subject, text, urls, fallbackYear);
  }

  if (
    fullHaystack.includes('panteratools.com') ||
    fullHaystack.includes('forafinancial.com/sp-partners/pantera') ||
    fullHaystack.includes('automated project messaging system') ||
    /plans\.com\/optout/i.test(fullHaystack) ||
    /\?accesskey=[A-Za-z0-9]+#projects\/\d+/i.test(fullHaystack)
  ) {
    return parsePantera(senderName, senderEmail, subject, text, urls, fallbackYear);
  }

  if (
    senderEmail.includes('downtobid.com') ||
    fullHaystack.includes('downtobid.com/') ||
    fullHaystack.includes('assets.downtobid.com')
  ) {
    return parseDowntobid(senderName, senderEmail, subject, text, urls, fallbackYear);
  }

  if (
    senderEmail.includes('reproconnect.com') ||
    fullHaystack.includes('reproconnect.com') ||
    fullHaystack.includes('planroom.com/go?invite_code=') ||
    fullHaystack.includes('mdplanroom.com')
  ) {
    return parseReproConnect(senderName, subject, text, urls, fallbackYear);
  }

  return emptyResult(null);
}
