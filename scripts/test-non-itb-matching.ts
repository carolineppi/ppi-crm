import assert from 'node:assert/strict';
import { findBestBidMatchForAddendum, ActiveBidCandidate } from '../src/lib/matching/match-addendums';
import {
  normalizePhoneDigits,
  normalizePersonName,
  normalizeDueDateDay,
  isConfirmedItbRecord,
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
    sender_email: 'sjenkins@tcco.com',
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
    client_name: 'MarkMiller',
    client_phone: '717-432-9728',
    sender_email: 'bids@lobar.com',
    bid_due_date: '2026-12-22T17:00:00Z',
    project_address_street: '4 Forge Road',
    project_address_city: 'Boiling Springs',
    project_address_state: 'PA',
  },
];

// 1. BuildingConnected message matching by project name ("10th Fl Regeneron Expansion")
const bcMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-1',
    email_subject: 'BuildingConnected Message: 10th Fl Regeneron Expansion',
    project_name: '10th Fl Regeneron Expansion',
    sender_email: 'team@buildingconnected.com',
  },
  activeBids
);
assert.ok(bcMatch, 'Expected BuildingConnected message to match 10th Fl Regeneron Expansion');
assert.equal(bcMatch.matchedBidNumber, 'BID-26-0412-1');
assert.equal(bcMatch.contractId, 'contract-reg');

// 2. Non-platform email matching by contact phone + contact name + due date (even with vague subject)
const nonPlatformPhoneContactMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-2',
    email_subject: 'Quick update on upcoming pricing',
    project_name: null,
    client_name: 'Sarah Jenkins',
    client_phone: '914.555.8821',
    bid_due_date: '2026-12-18',
  },
  activeBids
);
assert.ok(
  nonPlatformPhoneContactMatch,
  'Expected non-platform email with matching contact name + phone + due date to match'
);
assert.equal(nonPlatformPhoneContactMatch.matchedBidNumber, 'BID-26-0412-1');

// 3. Non-platform email matching by street address + due date + GC company
const addressMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-3',
    email_subject: 'Subcontractor award notice',
    client_company: 'Lobar Inc',
    project_address_street: '4 Forge Rd',
    bid_due_date: '2026-12-22',
  },
  activeBids
);
assert.ok(addressMatch, 'Expected match via normalized street address + GC + due date');
assert.equal(addressMatch.matchedBidNumber, 'BID-26-0415-1');

// 4. Normalizer checks
assert.equal(normalizePhoneDigits('+1 (914) 555-8821'), '9145558821');
assert.equal(normalizePersonName('  Sarah  Jenkins '), 'sarah jenkins');
assert.equal(normalizeDueDateDay('2026-12-18T17:00:00Z'), '2026-12-18');

// 5. Non-ITB records never count as ITB contractor bids
assert.equal(isConfirmedItbRecord({ email_intent: 'bid_won', intent_confidence: 0.99, is_human_labeled: true, human_label: 'Won' }), false);
assert.equal(isConfirmedItbRecord({ email_intent: 'bid_lost', intent_confidence: 0.99, is_human_labeled: true, human_label: 'Lost' }), false);
assert.equal(isConfirmedItbRecord({ email_intent: 'addendum_update', intent_confidence: 0.99, is_human_labeled: true, human_label: 'Addendum / RFI' }), false);
assert.equal(isConfirmedItbRecord({ email_intent: 'invitation_to_bid', intent_confidence: 0.92, is_human_labeled: false, human_label: null }), true);

console.log('ALL NON-ITB MATCHING & CONTRACT RULE TESTS PASSED!');
