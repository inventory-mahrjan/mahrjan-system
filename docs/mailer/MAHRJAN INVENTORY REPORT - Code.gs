// MAHRJAN INVENTORY REPORT — mailer for the Google Sheet "MAHRJAN INVENTORY REPORT"
// MAILER tab: C2 = send to (dropdown of the email IDs listed in C4:C), D2 = SEND button (runs sendReport).
// Email body = SUMMARY table. Attachments = PDF + Excel: SUMMARY, AJMAN, ALQUOZ (only the lines of the SUMMARY date).

var LOGO_ = 'https://inventory-mahrjan.github.io/mahrjan-system/mahrjan-logo.jpeg';
var GREEN_ = '#10783B', LIGHT_ = '#E6F2EA';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Mahrjan').addItem('Send report', 'sendReport').addToUi();
  dropdown_();
}

// MAILER C2: dropdown of the email IDs in C4:C (the list under EMAIL ID).
function dropdown_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('MAILER'); if (!sh) return;
  var rule = SpreadsheetApp.newDataValidation().requireValueInRange(sh.getRange('C4:C200'), true).setAllowInvalid(false).build();
  sh.getRange('C2').setDataValidation(rule);
}

function sendReport() {
  var ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone();
  var mailer = ss.getSheetByName('MAILER'), sum = ss.getSheetByName('SUMMARY');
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
