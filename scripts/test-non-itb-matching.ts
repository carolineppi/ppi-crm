import assert from 'node:assert/strict';
import { findBestBidMatchForAddendum, ActiveBidCandidate } from '../src/lib/matching/match-addendums';
import {
  doAddressesMatchOrConflict,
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
    sender_email: 'sjenkins@turner.com',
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

// 1. Matching Address FIRST (matches even when subject is generic & GC/contact differ)
const addressMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-addr',
    email_subject: 'Addendum #2 Site Improvements',
    project_address_street: '4 Forge Rd',
    project_address_city: 'Boiling Springs',
    project_address_state: 'PA',
  },
  activeBids
);
assert.ok(addressMatch, 'Expected match via matching street address');
assert.equal(addressMatch.matchedBidNumber, 'BID-26-0415-1');

// 2. Matching Job/Project Name SECOND
const bcMatch = findBestBidMatchForAddendum(
  {
    id: 'msg-1',
    email_subject: 'BuildingConnected Message: 10th Fl Regeneron Expansion',
    project_name: '10th Fl Regeneron Expansion',
    sender_email: 'team@buildingconnected.com',
  },
  activeBids
);
assert.ok(bcMatch, 'Expected match via exact project name');
assert.equal(bcMatch.matchedBidNumber, 'BID-26-0412-1');
assert.equal(bcMatch.contractId, 'contract-reg');

const lobarAddendum = findBestBidMatchForAddendum(
  {
    id: 'msg-lobar',
    email_subject: 'Notice of Addendum 3 and Bid Extension: GC - South Middleton Field',
  },
  activeBids
);
assert.ok(lobarAddendum, 'Expected match via project name containment');
assert.equal(lobarAddendum.matchedBidNumber, 'BID-26-0415-1');

// 3. NO MATCH on Contact + Phone + Corporate Email Domain + GC + Due Date without Address/Name
const contactGcEmailDueOnly = findBestBidMatchForAddendum(
  {
    id: 'msg-no-addr-no-name',
    email_subject: 'Addendum #1 - Updated Pricing Request',
    project_name: null,
    client_company: 'Turner Construction',
    client_name: 'Sarah Jenkins',
    client_phone: '914-555-8821',
    sender_email: 'sjenkins@turner.com',
    bid_due_date: '2026-12-18',
  },
  activeBids
);
assert.equal(
  contactGcEmailDueOnly,
  null,
  'Must NOT match on contact, phone, email domain, GC, or due date without matching address or project name'
);

// 4. NO MATCH on conflicting street addresses even with similar project name
const addressConflict = findBestBidMatchForAddendum(
  {
    id: 'msg-addr-conflict',
    email_subject: 'Addendum 4 - Regeneron Expansion',
    project_name: '10th Fl Regeneron Expansion',
    project_address_street: '999 Completely Different Blvd',
  },
  activeBids
);
assert.equal(addressConflict, null, 'Conflicting street addresses must never match');

// 5. NO MATCH on generic words ("High School Renovations") across different schools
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
assert.equal(unrelatedSchoolSameDay, null, 'Different school names must remain unmatched');

// 6. Address helper & ITB check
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
assert.equal(
  isConfirmedItbRecord({
    email_intent: 'addendum_update',
    intent_confidence: 0.99,
    is_human_labeled: true,
    human_label: 'Addendum / RFI',
  }),
  false
);

console.log('ALL ADDRESS-AND-NAME-ONLY NON-ITB MATCHING TESTS PASSED!');
