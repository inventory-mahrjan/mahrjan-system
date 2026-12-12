// MAHRJAN INVENTORY REPORT — mailer for the Google Sheet "MAHRJAN INVENTORY REPORT"
// MAILER tab: C2 = send to (dropdown of the email IDs listed in C4:C), D2 = SEND button (runs sendReport).
// Email body = SUMMARY table. Attachments = PDF + Excel: SUMMARY, AJMAN, ALQUOZ (only the lines of the SUMMARY date).

var LOGO_ = 'https://inventory-mahrjan.github.io/mahrjan-system/mahrjan-logo.jpeg';
var GREEN_ = '#10783B', LIGHT_ = '#E6F2EA';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Mahrjan').addItem('Send report', 'sendReport').addItem('Format MAILER tab', 'setupMailer').addToUi();
  dropdown_();
}

// MAILER C2: dropdown of the email IDs in C4:C (the list under EMAIL ID).
function dropdown_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('MAILER'); if (!sh) return;
  var rule = SpreadsheetApp.newDataValidation().requireValueInRange(sh.getRange('C4:C200'), true).setAllowInvalid(false).build();
  sh.getRange('C2').setDataValidation(rule);
}

// MAILER tab layout (run once from the editor, or Mahrjan › Format MAILER tab). Keeps the cells: C1 date, C2 email, D2 SEND, list from row 4.
function setupMailer() {
  var sh = SpreadsheetApp.getActive().getSheetByName('MAILER'), bd = '#cfe0d4';
  var last = Math.max(sh.getLastRow(), 12);
  sh.setHiddenGridlines(true);
  sh.getRange(1, 1, last, 5).setFontFamily('Arial').setFontSize(11).setVerticalAlignment('middle');
  sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 190); sh.setColumnWidth(3, 300); sh.setColumnWidth(4, 130); sh.setColumnWidth(5, 380);
  sh.setRowHeights(1, 2, 38); sh.setRowHeight(3, 30); sh.setRowHeights(4, last - 3, 26);
  // logo
  var lg = sh.getRange('A1:A2'); if (!lg.isPartOfMerge()) lg.merge();
  sh.getRange('A1').setFormula('=IMAGE("' + LOGO_ + '",1)').setHorizontalAlignment('center');
  // labels and inputs
  sh.getRange('B1:B2').setFontWeight('bold').setFontColor(GREEN_).setBackground(LIGHT_).setHorizontalAlignment('left')
    .setBorder(true, true, true, true, true, false, bd, SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange('C1').setNumberFormat('dd-MMM-yyyy');
  sh.getRange('C1:C2').setFontWeight('bold').setBackground('#ffffff').setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, false, bd, SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange('D1:D2').clearContent();
  sh.getRange('E1').setValue('MAHRJAN INVENTORY REPORT').setFontSize(16).setFontWeight('bold').setFontColor(GREEN_);
  sh.getRange('E2').setFontSize(10).setFontStyle('italic');
  // email list
  sh.getRange('A3:C3').setFontWeight('bold').setFontColor('#ffffff').setBackground(GREEN_).setHorizontalAlignment('center');
  sh.getRange(4, 1, last - 3, 3).setBackground('#ffffff').setHorizontalAlignment('left')
    .setBorder(true, true, true, true, true, true, bd, SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange('A3:C3').setBorder(true, true, true, true, true, false, GREEN_, SpreadsheetApp.BorderStyle.SOLID);
  // SEND button inside D2
  var d = sh.getDrawings()[0];
  if (d) d.setPosition(2, 4, 8, 5).setWidth(114).setHeight(28).setOnAction('sendReport');
  dropdown_();
  // lock the MAILER tab: only the owner can edit it
  var me = Session.getEffectiveUser();
  sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { p.remove(); });
  var pr = sh.protect().setDescription('MAILER - owner only');
  pr.addEditor(me); pr.removeEditors(pr.getEditors().filter(function (u) { return u.getEmail() !== me.getEmail(); }));
  if (pr.canDomainEdit()) pr.setDomainEdit(false);
}

// only the owner of this Google Sheet can send
function owner_() {
  var ss = SpreadsheetApp.getActive(), me = (Session.getActiveUser().getEmail() || '').toLowerCase();
  return me && me === ss.getOwner().getEmail().toLowerCase();
}

function sendReport() {
  var ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone();
  var mailer = ss.getSheetByName('MAILER'), sum = ss.getSheetByName('SUMMARY');
  if (!owner_()) { SpreadsheetApp.getActive().toast('Only the owner of this sheet can send the report.', 'MAILER'); return; }
  var pick = String(mailer.getRange('C2').getValue()).trim();
  var to = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pick) ? [pick] : [];
  if (!to.length) { status_(mailer, 'Select the email ID in C2.', true); return; }

  var date = sum.getRange('D3').getValue();
  if (!(date instanceof Date)) { status_(mailer, 'SUMMARY D3 has no date.', true); return; }
  var dTxt = Utilities.formatDate(date, tz, 'dd-MMM-yyyy'), title = 'MAHRJAN INVENTORY REPORT - ' + dTxt;

  status_(mailer, 'Sending…', false); SpreadsheetApp.flush();
  var files = buildFiles_(ss, date, title);
  MailApp.sendEmail({ to: to.join(','), subject: title, htmlBody: html_(sum, dTxt), attachments: files, name: 'Mahrjan Inventory' });
  status_(mailer, 'Sent ' + Utilities.formatDate(new Date(), tz, 'dd-MMM-yyyy HH:mm') + ' · ' + dTxt + ' · to ' + to.join(', '), false);
}

function status_(sh, msg, bad) { sh.getRange('E2').setValue(msg).setFontColor(bad ? '#b0432e' : GREEN_); }

// Email body: SUMMARY A5:I (header row 5 down to the TOTAL row), same Mahrjan mailer look.
function html_(sum, dTxt) {
  var last = sum.getLastRow(), v = sum.getRange(5, 1, last - 4, 9).getDisplayValues(), rows = [];
  for (var i = 0; i < v.length; i++) { if (!v[i].join('').trim()) break; rows.push(v[i]); if (i && v[i][0].trim().toUpperCase() === 'TOTAL') break; }
  var th = 'background:' + GREEN_ + ';color:#fff;padding:7px 8px;font-size:12px;border:1px solid #d5e3d9;';
  var td = 'padding:6px 8px;font-size:12px;border:1px solid #e3e9e5;';
  var h = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1b2b22;max-width:900px">' +
    '<table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-bottom:12px"><tr>' +
    '<td style="width:120px;padding:6px 0"><img src="' + LOGO_ + '" alt="Mahrjan" style="height:52px"></td>' +
    '<td style="padding:6px 0 6px 12px;border-left:3px solid ' + GREEN_ + '"><div style="font-size:18px;font-weight:bold;color:' + GREEN_ + '">MAHRJAN INVENTORY REPORT</div>' +
    '<div style="font-size:13px;margin-top:2px">Stock count as on ' + dTxt + '</div></td></tr></table>' +
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">';
  rows.forEach(function (r, i) {
    if (i === 0) { h += '<tr>' + r.map(function (c, j) { return '<th style="' + th + (j < 3 ? 'text-align:left' : 'text-align:right') + '">' + esc_(c) + '</th>'; }).join('') + '</tr>'; return; }
    var tot = /TOTAL$/i.test(r[0].trim());
    h += '<tr>' + r.map(function (c, j) {
      var neg = j >= 7 && /^-/.test(c.trim());
      var st = td + (j < 3 ? 'text-align:left;' : 'text-align:right;') + (tot ? 'background:' + LIGHT_ + ';font-weight:bold;' : '') + (neg ? 'color:#b0432e;' : '');
      return '<td style="' + st + '">' + esc_(c) + '</td>';
    }).join('') + '</tr>';
  });
  return h + '</table></div>';
}

function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// PDF + Excel: a temporary copy with SUMMARY (values), AJMAN and ALQUOZ (header + lines of the date only), then deleted.
function buildFiles_(ss, date, title) {
  var tz = ss.getSpreadsheetTimeZone(), key = Utilities.formatDate(date, tz, 'yyyyMMdd');
  var tmp = SpreadsheetApp.create(title + ' (temp)');
  try {
    ['SUMMARY', 'AJMAN', 'ALQUOZ'].forEach(function (n) {
      var src = ss.getSheetByName(n); if (!src) return;
      var c = src.copyTo(tmp).setName(n), rg = src.getDataRange(), vals = rg.getValues();
      if (n === 'SUMMARY') {
        c.getRange(1, 1, vals.length, vals[0].length).setValues(vals);   // formulas → values
      } else {
        var keep = vals.filter(function (r, i) { return i === 0 || (r[0] instanceof Date && Utilities.formatDate(r[0], tz, 'yyyyMMdd') === key); });
        c.getRange(1, 1, vals.length, vals[0].length).clearContent();
        if (keep.length) c.getRange(1, 1, keep.length, keep[0].length).setValues(keep);
        if (vals.length > keep.length) c.deleteRows(keep.length + 1, vals.length - keep.length);
      }
    });
    tmp.deleteSheet(tmp.getSheets()[0]);   // the blank "Sheet1"
    SpreadsheetApp.flush();
    var base = 'https://docs.google.com/spreadsheets/d/' + tmp.getId() + '/export?', hd = { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
    var pdf = UrlFetchApp.fetch(base + 'format=pdf&size=A4&portrait=false&fitw=true&gridlines=false&printtitle=false&sheetnames=false&pagenum=UNDEFINED&top_margin=0.4&bottom_margin=0.4&left_margin=0.4&right_margin=0.4', hd).getBlob().setName(title + '.pdf');
    var xlsx = UrlFetchApp.fetch(base + 'format=xlsx', hd).getBlob().setName(title + '.xlsx');
    return [pdf, xlsx];
  } finally {
    DriveApp.getFileById(tmp.getId()).setTrashed(true);
  }
}
