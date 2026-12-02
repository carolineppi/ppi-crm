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

// 5. PipelineSuite ITB (long CSI body where footer Login link appears late)
const pipeItb = parsePlatformEmail({
  senderEmail: 'dan.beigh@lobar.com',
  senderName: 'Dan Beigh',
  subject: 'INVITATION TO BID - RESPONSE NEEDED:GC - South Middleton Fieldhouse & Site Improvements',
  bodyText: ` Lobar, Inc
 INVITATION TO BID - RESPONSE NEEDED
 GC - South Middleton Fieldhouse & Site Improvements
 South Middleton School District
 Bids are due by: December 7, 2026 1:00 PM

---------------------

 To: Partition Plus Inc.
 Attn: Jim Hardesty
 PO Box 8
 Fallston, MD 21047

---------------------

 Project: GC - South Middleton Fieldhouse & Site Improvements
 Address: 4 Academy St
 Boiling Springs, PA 17007
 Bid Due: December 7, 2026 1:00 PM

---------------------

 Scope:
${'DIVISION 2-9 details '.repeat(140)}

---------------------

 10622: #622-Toil Comp. & Cubicles
 10690: #690-Toilet & Bath Accessories

---------------------

 You have been invited to bid on this project. Will you be bidding?

 Login at http://go.pipelinesuite.com/ls/click?upn=u001.JczMEAD9Z1bVTiBlAX08047niajTz-2BKlpThwgQhy5Zg-INVITE
 Project ID: 384519
 Security Key: Vg4$BgT!#

---------------------

 Lobar, Inc
 Dan Beigh
 ,
 P: 717-432-9728
 F:

---------------------

 Powered By PreconSuite Bid Management Software (Copyright 2002-2026) http://go.pipelinesuite.com/ls/click?upn=u001.D2FyDCcMgY5dp8-2BK-2BsliKm5-FOOTER`,
});
assert.equal(pipeItb.platform, 'PipelineSuite');
assert.equal(pipeItb.suggestedSticker, 'ITB');
assert.equal(pipeItb.projectName, 'GC - South Middleton Fieldhouse & Site Improvements');
assert.equal(pipeItb.clientCompany, 'Lobar, Inc');
assert.equal(pipeItb.contactName, 'Dan Beigh');
assert.equal(pipeItb.contactPhone, '717-432-9728');
assert.equal(pipeItb.contactEmail, 'dan.beigh@lobar.com');
assert.equal(pipeItb.addressStreet, '4 Academy St');
assert.equal(pipeItb.addressCity, 'Boiling Springs');
assert.equal(pipeItb.addressState, 'PA');
assert.equal(pipeItb.addressZip, '17007');
assert.equal(pipeItb.bidDueDate, '2026-12-07');
assert.equal(pipeItb.bidDueTime, '1:00 PM');
assert.equal(pipeItb.scopeSummary, '10622: #622-Toil Comp. & Cubicles; 10690: #690-Toilet & Bath Accessories');
assert.equal(pipeItb.accessKey, 'Vg4$BgT!#');
assert.ok(pipeItb.portalUrl?.includes('INVITE'));

// 6. PipelineSuite Notice of Addendum & Bid Extension
const pipeAdd = parsePlatformEmail({
  senderEmail: 'dan.beigh@lobar.com',
  senderName: 'Dan Beigh',
  subject: 'Notice of Addendum 3 and Bid Extension: GC - South Middleton Fieldhouse & Site Improvements',
  bodyText: ` Lobar, Inc
 GC - South Middleton Fieldhouse & Site Improvements

---------------------

 To: Partition Plus Inc.
 Attn: Jim Hardesty
 PO Box 8
 Fallston, MD 21047

---------------------

 Project: GC - South Middleton Fieldhouse & Site Improvements
 Address: 4 Academy St
 Boiling Springs, PA 17007
 Bid Due: December 10, 2026 2:30 PM

---------------------

 Summary:
 Addendum 3 has been issued for this project and is ready for download.
 The bid date has been extended. Please submit your quote by December 10th at 2:30pm.

---------------------

 Login at http://go.pipelinesuite.com/ls/click?upn=u001.ADDENDUM-LINK
 Project ID: 384519
 Security Key: Vg4$BgT!#

---------------------

 Lobar, Inc
 Dan Beigh
 P: 717-432-9728

---------------------

 Powered By PreconSuite Bid Management Software (Copyright 2002-2026) http://go.pipelinesuite.com/ls/click?upn=u001.FOOTER`,
});
assert.equal(pipeAdd.platform, 'PipelineSuite');
assert.equal(pipeAdd.suggestedSticker, 'Addendum / RFI');
assert.equal(pipeAdd.projectName, 'GC - South Middleton Fieldhouse & Site Improvements');
assert.equal(pipeAdd.bidDueDate, '2026-12-10');
assert.equal(pipeAdd.bidDueTime, '2:30 PM');
assert.equal(pipeAdd.accessKey, 'Vg4$BgT!#');

// 7. PipelineSuite Follow-Up with direct projects.pipelinesuite.com URL
const pipeFollowUp = parsePlatformEmail({
  senderEmail: 'nay@eciconstruction.com',
  senderName: 'Nick Yinger',
  subject: 'Invitation to Bid - Fort Indiantown Gap - Fitzpatrick Hall Readiness Center',
  bodyText: `I am following up on the bid invite for the Fort Indiantown Gap - Fitzpatrick Hall Readiness Center in Fort Indiantown, PA.
All project documents are available at https://projects.pipelinesuite.com/ehPipelineSubs/dspOpenProject/projectID/384300/s/AwNy4hPaqrSbPJuElmd6BA
Nick Yinger | Estimator | eciConstruction
p: 717.638.3325`,
});
assert.equal(pipeFollowUp.platform, 'PipelineSuite');
assert.equal(pipeFollowUp.suggestedSticker, 'ITB');
assert.equal(pipeFollowUp.projectName, 'Fort Indiantown Gap - Fitzpatrick Hall Readiness Center');
assert.equal(pipeFollowUp.clientCompany, 'eciConstruction');
assert.equal(pipeFollowUp.contactName, 'Nick Yinger');
assert.equal(pipeFollowUp.addressCity, 'Fort Indiantown');
assert.equal(pipeFollowUp.addressState, 'PA');
assert.ok(pipeFollowUp.portalUrl?.includes('dspOpenProject/projectID/384300'));

// 8. Pantera Tools Classic ITB (rand* construction with CSS-stripped HTML)
const panteraRandItb = parsePlatformEmail({
  senderEmail: 'aolsen@randcc.com',
  senderName: 'Aidan Olsen',
  subject: 'NRECA 4401 2nd Floor - Invitation to Bid from rand* construction corporation',
  bodyText: '/* FONTS */ @media screen { @font-face { font-family: Lato; } }',
  bodyHtml: `<html><body>
    <div>INVITATION TO BID</div>
    <table><tr><td>TO:</td><td>Partition Plus, Inc.</td><td>FROM:</td><td>Aidan Olsen</td></tr>
    <tr><td></td><td>Jennifer MacPherson</td><td></td><td>aolsen@randcc.com</td></tr></table>
    <a href="https://www.randplans.com#files/share/00DDA53D2D">files</a>
    <a href="https://www.randplans.com?accesskey=3A3976D5D9#projects/531396/?response=ACCEPT">ACCEPT</a>
    <a href="https://www.randplans.com?accesskey=3A3976D5D9#projects/531396">VIEW DRAWINGS</a>
    <div>PROJECT:<br/>NRECA 4401 2nd Floor<br/>4401 Wilson Blvd.<br/>Arlington, VA 22203</div>
    <div>DESCRIPTION:<br/>Project scope includes interior alterations to 8000 sqft.</div>
    <div>BID DATE:<br/>12/14/2026 / 05:00 PM Eastern</div>
    <div>To access plans, CLICK HERE or go to www.randplans.com and enter Access Key: 3A3976D5D9</div>
    <p>Note: This message was sent from an Automated Project Messaging System. <a href="https://www.randplans.com/optout">optout</a></p>
  </body></html>`,
});
assert.equal(panteraRandItb.platform, 'Pantera');
assert.equal(panteraRandItb.suggestedSticker, 'ITB');
assert.equal(panteraRandItb.projectName, 'NRECA 4401 2nd Floor');
assert.equal(panteraRandItb.clientCompany, 'rand* construction corporation');
assert.equal(panteraRandItb.contactName, 'Aidan Olsen');
assert.equal(panteraRandItb.contactEmail, 'aolsen@randcc.com');
assert.equal(panteraRandItb.addressStreet, '4401 Wilson Blvd.');
assert.equal(panteraRandItb.addressCity, 'Arlington');
assert.equal(panteraRandItb.addressState, 'VA');
assert.equal(panteraRandItb.addressZip, '22203');
assert.equal(panteraRandItb.bidDueDate, '2026-12-14');
assert.equal(panteraRandItb.bidDueTime, '05:00 PM');
assert.equal(panteraRandItb.accessKey, '3A3976D5D9');
assert.equal(panteraRandItb.portalUrl, 'https://www.randplans.com?accesskey=3A3976D5D9#projects/531396');
assert.equal(panteraRandItb.downloadUrl, 'https://www.randplans.com#files/share/00DDA53D2D');

// 9. Pantera Modern PlanRoom ITB (Independence Construction)
const panteraIcvgcItb = parsePlatformEmail({
  senderEmail: 'vsanson@icvgc.com',
  senderName: 'Vicki Sanson',
  subject: 'Request for Proposal-Dutch Bros Carrollton VA DUE 12-21-26',
  bodyText: `INVITATION TO BID
Project/Location:
Dutch Bros. Coffee #VA0108
13491 Carrollton Blvd.
Carrollton , VA 23314
Project Description:
This is a freestanding building with full site work.
Subcontractor Bid Due:
12/21/2026 12:00 PM Eastern
Bid Coordinator:
Vicki Sanson - vsanson@icvgc.com - 757-490-1500 - 757-552-0768
To access plans CLICK HERE or visit www.icvgcplans.com and enter Access Key: 72DCCFE9CB`,
  bodyHtml: `<a href="https://www.icvgcplans.com?accesskey=72DCCFE9CB#projects/531458">VIEW DRAWINGS</a><img src="https://app.panteratools.com/images/226801.jpg"/>`,
});
assert.equal(panteraIcvgcItb.platform, 'Pantera');
assert.equal(panteraIcvgcItb.suggestedSticker, 'ITB');
assert.equal(panteraIcvgcItb.projectName, 'Dutch Bros. Coffee #VA0108');
assert.equal(panteraIcvgcItb.contactName, 'Vicki Sanson');
assert.equal(panteraIcvgcItb.contactPhone, '757-490-1500');
assert.equal(panteraIcvgcItb.addressStreet, '13491 Carrollton Blvd.');
assert.equal(panteraIcvgcItb.addressCity, 'Carrollton');
assert.equal(panteraIcvgcItb.addressState, 'VA');
assert.equal(panteraIcvgcItb.addressZip, '23314');
assert.equal(panteraIcvgcItb.bidDueDate, '2026-12-21');
assert.equal(panteraIcvgcItb.bidDueTime, '12:00 PM');
assert.equal(panteraIcvgcItb.accessKey, '72DCCFE9CB');

// 10. Downtobid ITB
const downtobidItb = parsePlatformEmail({
  senderEmail: 'nancy.skeptonconstruction@gc.downtobid.com',
  senderName: 'Nancy Slemmer (via Downtobid)',
  subject: 'NCC Learning Commons Renovation - ITB - Bethlehem, PA',
  bodyText: `Hi Estimating,
We'd like to extend an invitation for Partition Plus Inc to submit a proposal for an upcoming project in Bethlehem, PA.
 * Name: NCC Learning Commons Renovation
 * Location: 3835 Green Pond Rd, Bethlehem, PA 18020, USA
 * - Toilet Compartments, - Toilet Accessories packages
 * Due Date: December 15, 2026 at 1:00 PM
 * Prevailing Wage
https://downtobid.com/planroom/ashwivypbvg?c=jhwt7ggbzcc
Nancy M. Slemmer
Skepton Construction, Inc.
P: 215-679-7147 x123`,
});
assert.equal(downtobidItb.platform, 'Downtobid');
assert.equal(downtobidItb.suggestedSticker, 'ITB');
assert.equal(downtobidItb.projectName, 'NCC Learning Commons Renovation');
assert.equal(downtobidItb.clientCompany, 'Skepton Construction, Inc.');
assert.equal(downtobidItb.contactName, 'Nancy Slemmer');
assert.equal(downtobidItb.contactPhone, '215-679-7147 x123');
assert.equal(downtobidItb.addressStreet, '3835 Green Pond Rd');
assert.equal(downtobidItb.addressCity, 'Bethlehem');
assert.equal(downtobidItb.addressState, 'PA');
assert.equal(downtobidItb.addressZip, '18020');
assert.equal(downtobidItb.bidDueDate, '2026-12-15');
assert.equal(downtobidItb.bidDueTime, '1:00 PM');
assert.equal(downtobidItb.portalUrl, 'https://downtobid.com/planroom/ashwivypbvg?c=jhwt7ggbzcc');

// 11. Downtobid Act 101 Notice
const downtobidNotice = parsePlatformEmail({
  senderEmail: 'nancy.skeptonconstruction@gc.downtobid.com',
  senderName: 'Nancy Slemmer',
  subject: 'NCC Learning Commons Renovation: PENNSYLVANIA ACT 101 (SENATE BILL 908)',
  bodyText: `Downtobid [https://assets.downtobid.com/email-assets/dtb-email-logo.png]
NCC LEARNING COMMONS RENOVATION
3835 Green Pond Rd, Bethlehem, PA 18020, USA
Scope: All Bidding Subcontractors and Suppliers`,
  bodyHtml: `<a href="https://downtobid.com/planroom/ashwivypbvg/revisions?c=jhwt7ggbzcc">View</a>`,
});
assert.equal(downtobidNotice.platform, 'Downtobid');
assert.equal(downtobidNotice.suggestedSticker, 'Addendum / RFI');
assert.equal(downtobidNotice.addressCity, 'Bethlehem');
assert.equal(downtobidNotice.addressState, 'PA');
assert.ok(downtobidNotice.portalUrl?.includes('/revisions'));

// 12. ReproConnect ITB / Update Notification
const reproItb = parsePlatformEmail({
  senderEmail: 'no-reply@reproconnect.com',
  senderName: 'Mackenzie Contracting',
  subject: 'Invitation to Bid',
  bodyText: `Invitation to Bid
From *Mackenzie Contracting*
To
* Lisa Partition Plus, Inc. *
Project *Medstar MMMC*
View project online and submit your response
<https://www.mackenzieplanroom.com/go?invite_code=13860-647954-51&email=1>

Medstar MMC Primary Care
18111 Prince Phillip Drive, Suite 300
Olney, MD

Scope of Work – Project consists of a renovation of the complete build out of newly leased space.

PM: Scott Albright
Send bids to: salbright@mackenziecontracting.com and kkincer@mackenziecontracting.com
Bids Due: 12/8/2026 by EOD`,
  bodyHtml: `<a href="https://www.mackenzieplanroom.com/go?invite_code=13860-647954-51&email=1">View</a><a href="https://www.mackenzieplanroom.com/go?invite_code=13860-647954-51&u=1">Unsubscribe</a>`,
});
assert.equal(reproItb.platform, 'ReproConnect');
assert.equal(reproItb.suggestedSticker, 'ITB');
assert.equal(reproItb.clientCompany, 'Mackenzie Contracting');
assert.equal(reproItb.projectName, 'Medstar MMC Primary Care');
assert.equal(reproItb.contactName, 'Scott Albright');
assert.equal(reproItb.contactEmail, 'salbright@mackenziecontracting.com');
assert.equal(reproItb.addressStreet, '18111 Prince Phillip Drive, Suite 300');
assert.equal(reproItb.addressCity, 'Olney');
assert.equal(reproItb.addressState, 'MD');
assert.equal(reproItb.bidDueDate, '2026-12-08');
assert.equal(reproItb.portalUrl, 'https://www.mackenzieplanroom.com/go?invite_code=13860-647954-51&email=1');

// 13. Unparsed direct email returns platform: null
const directEmail = parsePlatformEmail({
  senderEmail: 'pwhite@infinitybuildinginc.com',
  senderName: 'Paul White',
  subject: 'DTLR Mondawmin Mall',
  bodyText: 'Hi team, please price toilet partitions for DTLR Mondawmin Mall due Friday.',
});
assert.equal(directEmail.platform, null);

console.log('ALL PLATFORM PARSER TESTS PASSED!');
