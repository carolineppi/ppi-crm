const { predict } = require('./test_model_parity_lib');

console.log('Addendum test:', predict("Addendum #2 - City Hall Renovation", "Please see revised architectural drawings.", "addendum_2.pdf"));
console.log('Reminder test:', predict("Reminder: Bids Due Tomorrow at 2 PM", "Please let us know if you will be bidding.", ""));
console.log('Award test:', predict("Subcontract Agreement - Award Notification", "We are pleased to award you the subcontract.", "agreement.pdf"));
