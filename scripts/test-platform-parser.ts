import assert from 'node:assert/strict';
import { parsePlatformEmail } from '../src/lib/email-parser/platform-parser';

// 1. BuildingConnected ITB
const bcItb = parsePlatformEmail({
  senderEmail: 'team@buildingconnected.com',
  senderName: 'Andrew Royappa (CAVU Construction)',
  subject: 'Bid Invite: Richmond VA Renovate SPS Phase III Project',
  bodyText: `BuildingConnected

Andrew Royappa from
CAVU Construction has invited
you to
bid on

Richmond VA Renovate SPS Phase III: Signage & Specialties
----------------------------------------------------------

View this RFP (
https://app.buildingconnected.com/goto/6b0f30f367af1b003455e0711a2335736feistb )

Project Details
---------------

Location:
1201 Broad Rock Boulevard, Richmond, VA 23224, United States of America

Job Walk:
December 2, 2026

Bid Due:
January 4, 2027

Client Details
--------------

Lead:
Andrew Royappa

Project Engineer • +1 850-384-7505 • aroyappa@cavucg.com

company

CAVU Construction
6422 West 80th Drive, B, Arvada, CO 80003, United States of America`,
});

assert.equal(bcItb.platform, 'BuildingConnected');
assert.equal(bcItb.suggestedSticker, 'ITB');
assert.equal(bcItb.projectName, 'Richmond VA Renovate SPS Phase III');
assert.equal(bcItb.scopeSummary, 'Signage & Specialties');
assert.equal(bcItb.clientCompany, 'CAVU Construction');
assert.equal(bcItb.contactName, 'Andrew Royappa');
assert.equal(bcItb.contactPhone, '+1 850-384-7505');
assert.equal(bcItb.contactEmail, 'aroyappa@cavucg.com');
assert.equal(bcItb.addressStreet, '1201 Broad Rock Boulevard');
assert.equal(bcItb.addressCity, 'Richmond');
assert.equal(bcItb.addressState, 'VA');
assert.equal(bcItb.addressZip, '23224');
assert.equal(bcItb.bidDueDate, '2027-01-04');
assert.equal(
  bcItb.portalUrl,
  'https://app.buildingconnected.com/goto/6b0f30f367af1b003455e0711a2335736feistb'
);

// 2. TradeTapp Qualification (should NOT be ITB)
const tt = parsePlatformEmail({
  senderEmail: 'no_reply@tradetapp.com',
  senderName: 'Coakley & Williams via TradeTapp',
  subject: 'Coakley & Williams has invited you to qualify',
  bodyText: `Juliana Barros-Villegas from Coakley & Williams has invited you to complete their qualification questionnaire.
https://app.buildingconnected.com/_/risk/qual-invite/1215604
Contact Coakley & Williams <jbarrosvillegas@coakleywilliams.com>`,
});
assert.equal(tt.platform, 'TradeTapp');
assert.equal(tt.suggestedSticker, 'General');
assert.equal(tt.clientCompany, 'Coakley & Williams');
assert.equal(tt.contactEmail, 'jbarrosvillegas@coakleywilliams.com');
assert.equal(tt.portalUrl, 'https://app.buildingconnected.com/_/risk/qual-invite/1215604');

// 3. Procore ITB
const procoreItb = parsePlatformEmail({
  senderEmail: 'gilbane_building_company@procoretech.com',
  senderName: 'Matt Karle (Gilbane Building Company)',
  subject: 'JH Consolidated Service Center - OR Service Area - Phase 1: Invitation to bid',
  bodyText: `Bid Due: Thursday, December 3, 2026 at 02:00 pm
View in Procore <https://app.procore.com/155363/company/planroom/route_to_bid_sheet/66363801?from_email=initial>
Download Documents <https://app.procore.com/155363/company/planroom/download_zip?bid_id=66363801>
Project Name
JH Consolidated Service Center - OR Service Area - Phase 1
Bid Form Name
10A Specialties
Address:
5300 Holabird Ave
Baltimore, MD
Client Details
Matt Karle - mkarle@gilbaneco.com
Mobile: (410) 585-4160`,
});
assert.equal(procoreItb.platform, 'Procore');
assert.equal(procoreItb.suggestedSticker, 'ITB');
assert.equal(procoreItb.projectName, 'JH Consolidated Service Center - OR Service Area - Phase 1');
assert.equal(procoreItb.clientCompany, 'Gilbane Building Company');
assert.equal(procoreItb.addressStreet, '5300 Holabird Ave');
assert.equal(procoreItb.addressCity, 'Baltimore');
assert.equal(procoreItb.addressState, 'MD');
assert.equal(procoreItb.bidDueDate, '2026-12-03');
assert.equal(procoreItb.bidDueTime, '02:00 PM');
assert.equal(procoreItb.scopeSummary, '10A Specialties');
assert.ok(procoreItb.portalUrl?.includes('route_to_bid_sheet'));
assert.ok(procoreItb.downloadUrl?.includes('download_zip'));

// 4. SmartBid ITB
const smartBidItb = parsePlatformEmail({
  senderEmail: 'estimating@morgankeller.com',
  senderName: 'Kelly Ballantine',
  subject: 'Lasting Change Renovation Invitation to Bid',
  bodyText: `If this link does not work, please go to https://securecc.smartbidnet.com/LAWJ and enter the access key: b6c304da0472022
| Click Here to View the Project <https://securecc.smartbidnet.com/Main/Login.aspx?cId=bp_1628063582&sBidId=883151&st=105&e=1>
*Company Name:* Partition Plus, Inc. (Forest Hill, MD)
*Address:* 341 Granary Road
Forest Hill, MD - 21050-
*Phone:* (410) 879-6200
INVITATION TO BID
*Title:*
Lasting Change Renovation
*Location:*
18618 Crestwood Drive - Hagerstown , MD 21742-
*Bid Due Date:* December 10, 2026 05:00 PM (ET)
*Contact:*
Patrick Gill *Phone:*
(301) 663-0626 x271
Thank you for bidding with Morgan-Keller, Inc.`,
});
assert.equal(smartBidItb.platform, 'SmartBid');
assert.equal(smartBidItb.suggestedSticker, 'ITB');
assert.equal(smartBidItb.projectName, 'Lasting Change Renovation');
assert.equal(smartBidItb.clientCompany, 'Morgan-Keller, Inc');
assert.equal(smartBidItb.addressStreet, '18618 Crestwood Drive');
assert.equal(smartBidItb.addressCity, 'Hagerstown');
assert.equal(smartBidItb.addressState, 'MD');
assert.equal(smartBidItb.addressZip, '21742');
assert.equal(smartBidItb.bidDueDate, '2026-12-10');
assert.equal(smartBidItb.bidDueTime, '05:00 PM');
assert.equal(smartBidItb.contactName, 'Patrick Gill');
assert.equal(smartBidItb.contactPhone, '(301) 663-0626 x271');
assert.equal(smartBidItb.accessKey, 'b6c304da0472022');
assert.ok(smartBidItb.portalUrl?.includes('st=105'));

console.log('ALL PLATFORM PARSER TESTS PASSED!');
