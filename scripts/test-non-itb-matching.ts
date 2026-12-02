import assert from 'node:assert/strict';
import { findBestBidMatchForAddendum, ActiveBidCandidate } from '../src/lib/matching/match-addendums';
import {
  doAddressesMatchOrConflict,
  isConfirmedItbRecord,
  isPlatformOrAutomatedSender,
  normalizeDueDateDay,
  normalizePersonName,
  normalizePhoneDigits,
} from '../src/lib/contracts/contractManager';

const activeBids: ActiveBidCandidate[] = [
  {
    id: 'bid-regeneron-1',
    contract_id: 'contract-reg',
    bid_number: 'BID-26-0412-1',
    email_subject: 'Invitation to Bid: 10th Fl Regeneron Expansion - Drywall & Ceilings',
    project_name: '10th Fl Regeneron Expansion',
    client_company: 'Turner Construction',
    client_name: 'Sarah Jenkins',
    client_phone: '(914) 555-8821',
    sender_email: 'team@buildingconnected.com',
    bid_due_date: '2026-12-18T17:00:00Z',
    project_address_street: '777 Old Saw Mill River Rd',
    project_address_city: 'Tarrytown',
    project_address_state: 'NY',
    assigned_estimator_name: 'Justin',
  },
  {
    id: 'bid-south-mid-1',
    contract_id: 'contract-sm',
    bid_number: 'BID-26-0415-1',
    email_subject: 'INVITATION TO BID: GC - South Middleton Fieldhouse & Site Improvements',
    project_name: 'South Middleton Fieldhouse & Site Improvements',
    client_company: 'Lobar, Inc.',
    client_name: 'Mark Miller',
    client_phone: '717-432-9728',
    sender_email: 'bids@lobar.com',
    bid_due_date: '2026-12-22T17:00:00Z',
    project_address_street: '4 Forge Road',
    project_address_city: 'Boiling Springs',
    project_address_state: 'PA',
  },
  {
    id: 'bid-carlisle-hs',
    contract_id: 'contract-chs',
    bid_number: 'BID-26-0418-1',
    email_subject: 'ITB: Carlisle High School Renovations',
    project_name: 'Carlisle High School Renovations',
    client_company: 'Turner Construction',
    sender_email: 'team@buildingconnected.com',
    bid_due_date: '2026-12-18T17:00:00Z',
    project_address_street: '623 W Penn St',
    project_address_city: 'Carlisle',
    project_address_state: 'PA',
  },
];

// 1. Solid Project Name match on BuildingConnected -> matches cleanly
const bcMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-1',
    email_subject: 'BuildingConnected Message: 10th Fl Regeneron Expansion',
    project_name: '10th Fl Regeneron Expansion',
    sender_email: 'team@buildingconnected.com',
  },
  activeBids
);
assert.ok(bcMatch, 'Expected BuildingConnected message with exact project name to match');
assert.equal(bcMatch.matchedBidNumber, 'BID-26-0412-1');
assert.equal(bcMatch.contractId, 'contract-reg');

// 2. Truncated project name match ("Notice of Addendum 3 ...: GC - South Middleton Field") -> matches
const lobarAddendum = findBestBidMatchForAddendum(
  {
    id: 'msg-lobar',
    email_subject: 'Notice of Addendum 3 and Bid Extension: GC - South Middleton Field',
    client_company: 'Lobar, Inc.',
    sender_email: 'bids@lobar.com',
    bid_due_date: '2026-12-22',
  },
  activeBids
);
assert.ok(lobarAddendum, 'Expected Lobar truncated addendum subject to match South Middleton Fieldhouse');
assert.equal(lobarAddendum.matchedBidNumber, 'BID-26-0415-1');

// 3. Matching street address + GC + due date -> matches even with short subject
const addressMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-3',
    email_subject: 'Addendum #2 Site Improvements',
    client_company: 'Lobar Inc',
    project_address_street: '4 Forge Rd',
    bid_due_date: '2026-12-22',
  },
  activeBids
);
assert.ok(addressMatch, 'Expected match via normalized street address + GC + due date');
assert.equal(addressMatch.matchedBidNumber, 'BID-26-0415-1');

// 4. PLATFORM FALSE POSITIVE GUARD: Same platform sender + same GC + same due date + generic words ("High School Renovations")
// MUST stay unmatched when distinctive name/project does NOT match!
const unrelatedSchoolSameDay = findBestBidMatchForAddendum(
  {
    id: 'msg-false-pos-1',
    email_subject: 'Addendum #1 - Mechanicsburg High School Renovations',
    project_name: 'Mechanicsburg High School Renovations',
    client_company: 'Turner Construction',
    sender_email: 'team@buildingconnected.com',
    bid_due_date: '2026-12-18',
  },
  activeBids
);
assert.equal(
  unrelatedSchoolSameDay,
  null,
  'Must leave unmatched when project name differs even with same platform sender, GC, due date, and generic words'
);

// 5. ADDRESS CONFLICT GUARD: Conflicting street addresses MUST never auto-match even if title/due date look similar
const addressConflict = findBestBidMatchForAddendum(
  {
    id: 'msg-addr-conflict',
    email_subject: 'Addendum 4 - Regeneron Lab Expansion',
    project_name: 'Regeneron Expansion',
    project_address_street: '999 Completely Different Blvd',
    client_company: 'Turner Construction',
    bid_due_date: '2026-12-18',
  },
  activeBids
);
assert.equal(
  addressConflict,
  null,
  'Must leave unmatched when both emails list conflicting street addresses'
);

// 6. VAGUE EMAIL GUARD: Same due date & sender email with NO job name & NO address -> must stay unmatched for human review
const noAnchorEmail = findBestBidMatchForAddendum(
  {
    id: 'msg-no-anchor',
    email_subject: 'Quick update on upcoming pricing',
    project_name: null,
    client_company: 'Lobar, Inc.',
    sender_email: 'bids@lobar.com',
    bid_due_date: '2026-12-22',
  },
  activeBids
);
assert.equal(
  noAnchorEmail,
  null,
  'Must leave unmatched when neither job name nor address provides a solid anchor'
);

// 7. Helpers
assert.equal(isPlatformOrAutomatedSender('team@buildingconnected.com'), true);
assert.equal(isPlatformOrAutomatedSender('no-reply@procore.com'), true);
assert.equal(isPlatformOrAutomatedSender('jdoe@lobar.com'), false);
assert.equal(
  doAddressesMatchOrConflict(
    { street: '4 Forge Rd', city: 'Boiling Springs', state: 'PA' },
    { street: '4 Forge Road', city: 'Boiling Springs', state: 'PA' }
  ),
  'match'
);
assert.equal(
  doAddressesMatchOrConflict(
    { street: '4 Forge Rd', city: 'Boiling Springs', state: 'PA' },
    { street: '623 W Penn St', city: 'Carlisle', state: 'PA' }
  ),
  'conflict'
);
assert.equal(normalizePhoneDigits('+1 (914) 555-8821'), '9145558821');
assert.equal(normalizePersonName('  Sarah  Jenkins '), 'sarah jenkins');
assert.equal(normalizeDueDateDay('2026-12-18T17:00:00Z'), '2026-12-18');
assert.equal(
  isConfirmedItbRecord({
    email_intent: 'bid_won',
    intent_confidence: 0.99,
    is_human_labeled: true,
    human_label: 'Won',
  }),
  false
);

console.log('ALL STRICT MATCHING & CONTRACT SWITCH TESTS PASSED!');
