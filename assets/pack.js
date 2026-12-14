/*
 * What goes into the bulk download ZIP next to the contracts (assets/contract.js):
 *   EPWPPack.bankForm()      Coega's "Information For Employee Wages" (V:\04\17.8.12\003, Rev. 0),
 *                            one for each person, with the name, ID number and address filled in.
 *   EPWPPack.sheet()         the SBFS payroll onboarding (take-on) sheet, one for each institution.
 *   EPWPPack.instructions()  one page for the district office and the institution.
 * Both PDFs are drawn with the PDF writer of the website (index.html).
 */
(function () {
  'use strict';

  var INK = '#111111', GREEN = '#0a6b3d';

  function wrap(doc, widthOf, text, size, bold, max) {
    var lines = [], line = '';
    doc.safe(text).replace(/\s+/g, ' ').trim().split(' ').forEach(function (w) {
      while (widthOf(w, size, bold) > max) {   // a word longer than the line
        if (line) { lines.push(line); line = ''; }
        var n = w.length - 1;
        while (n > 1 && widthOf(w.slice(0, n), size, bold) > max) n--;
        lines.push(w.slice(0, n));
        w = w.slice(n);
      }
      var next = line ? line + ' ' + w : w;
      if (widthOf(next, size, bold) > max) { lines.push(line); line = w; } else line = next;
    });
    lines.push(line);
    return lines;
  }
  function frame(doc, x, y, w, h, t) {
    [[x, y, w, t], [x, y + h - t, w, t], [x, y, t, h], [x + w - t, y, t, h]].forEach(function (b) { doc.rect(b[0], b[1], b[2], b[3], INK); });
  }

  /* ---------- the bank form ---------- */
  // Positions are those of the original form. logo: /Im1.
  function bankForm(doc, widthOf, logo, p) {
    var L = 85.1, R = 538, name = ((p.name || '') + ' ' + (p.surname || '')).replace(/\s+/g, ' ').trim();
    var dots = function (from, to, y) {
      var n = Math.floor((to - from) / widthOf('.', 10, false));
      doc.text(from, y, new Array(Math.max(0, n) + 1).join('.'), 10, false, INK);
    };
    // A value sits just above its dotted line, smaller when it is long.
    var value = function (x, y, text, max) {
      var size = 10.5;
      while (size > 6 && widthOf(doc.safe(text), size, true) > max) size -= 0.5;
      doc.text(x + 3, y - 2, text, size, true, INK);
    };
    var label = function (y, text, to) {
      doc.text(L, y, text, 10, false, INK);
      dots(L + widthOf(text, 10, false) + 1, to || R, y);
    };
    var heading = function (y, text, size) {
      doc.text(L, y, text, size || 10, true, INK);
      doc.rect(L, y + 1.1, widthOf(text, 10, true), 1, INK);
    };
    doc.image(468, 2.7, 90.9, 119.2, 'Im1');
    doc.text(L, 72, 'Information For Employee Wages', 13, true, INK);
    [[82.3, 54.6], [148.5, 83.5], [243.5, 106.5], [361.5, 95]].forEach(function (b) { frame(doc, 79.2, b[0], 465.5, b[1], 0.5); });

    heading(110.3, 'Name of Employee');
    doc.text(174.5, 110.3, ':', 10, false, INK);
    dots(177.5, Math.max(318, Math.min(R, 183 + widthOf(doc.safe(name), 10.5, true))), 110.3);
    value(178, 110.3, name, R - 182);
    heading(127.6, 'Identity Number');
    dots(161.2, 321, 127.6);
    value(178, 127.6, p.id || '', 140);

    heading(170.8, 'Address:');
    dots(131.2, R, 170.8); dots(130, R, 193.8); dots(130, R, 216.9);
    var size = 10.5, lines = wrap(doc, widthOf, p.address || '', size, true, 400);
    while (lines.length > 3 && size > 6) { size -= 0.5; lines = wrap(doc, widthOf, p.address, size, true, 400); }
    lines.slice(0, 3).forEach(function (t, i) { doc.text(134, [170.8, 193.8, 216.9][i] - 2, t, size, true, INK); });

    heading(254.3, 'Bank Details');
    label(277.4, 'Bankers:'); label(300.3, 'Branch Name:'); label(323.3, 'Branch Code:'); label(346.4, 'Account No:');
    heading(372.3, 'Accounts Contact Person');
    doc.text(207.4, 372.3, ':', 10, false, INK);
    label(395.3, 'Name: '); label(429.9, 'Telephone No: '); label(452.8, 'Email Address: ');

    doc.text(L, 494.6, 'I', 10, false, INK);
    dots(88.5, 500, 494.6);
    value(90, 494.6, name, 400);
    doc.text(501, 494.6, 'declare', 10, false, INK);
    doc.text(L, 511.9, 'that all the information given above is true and correct.', 10, false, INK);
    dots(L, 230, 546.3);
    doc.text(L, 563.6, 'Signed', 10, false, INK);
    frame(doc, 85.1, 575, 202.3, 119, 0.75);
    frame(doc, 333, 574, 202.3, 120, 0.75);
    doc.text(340.6, 586.5, 'Bank Stamp (if no bank confirmation letter', 9, false, INK);
    doc.text(340.6, 596.8, 'provided)', 9, false, INK);
    doc.rect(83.7, 790.2, 456.5, 0.8, INK);
    doc.text(L, 797.5, 'V:\\04\\17.8.12\\003', 7, false, INK);
    doc.text(296.3, 797.5, '1/1', 7, false, INK);
    doc.text(472.2, 797.5, 'Rev. 0 19/07/2017', 7, false, INK);
  }

  /* ---------- the payroll onboarding sheet ---------- */
  // [heading as in the SBFS template, what to type, example, what it is filled in with (p: a person)]
  // "x" in the last place: the institution must complete or check this column (yellow).
  var COLUMNS = [
    ['EmployeeCode', 'Leave open. SBFS assigns it.', '', null],
    ['TitleTypeID', 'MR, MS, MRS, MISS or DR.', 'MS', function (p) { return up(p.title).replace(/\./g, ''); }, 'x'],
    ['Initials', 'First letter of each first name. Filled in.', 'D', function (p) {
      return up(p.name).split(/[\s-]+/).map(function (w) { return w.charAt(0); }).join('');
    }],
    ['FirstName', 'Filled in. Check against the ID document.', 'DES', function (p) { return up(p.name); }],
    ['LastName', 'Filled in. Check against the ID document.', 'WEST', function (p) { return up(p.surname); }],
    ['MaritalStatusTypeID', 'Marital status, short form. SIN means single.', 'SIN', null, 'x'],
    ['IdentityTypeID', 'ID (South African ID number) or PASSPORT. Filled in.', 'ID', function (p) { return p.id ? 'ID' : ''; }, 'x'],
    ['IDNumber', '13 digits. Filled in. Check against the ID document.', '0000000000000', function (p) { return p.id; }, 'x'],
    ['BirthDate', 'Year/month/day. Filled in from the ID number.', '0000/00/00', function (p) { return String(p.dob || '').replace(/-/g, '/'); }, 'x'],
    ['Gender', 'M or F. Filled in.', 'M', function (p) { return { Male: 'M', Female: 'F' }[p.gender] || ''; }, 'x'],
    ['LanguageTypeID', 'Home language.', 'ENG, AFR, Xhosa', null, 'x'],
    // The 11th digit of the ID number: 0 is a South African citizen.
    ['NationalityCountryCode', 'ZAF for a South African. Filled in for citizens.', 'ZAF', function (p) { return /^\d{10}0\d\d$/.test(p.id) ? 'ZAF' : ''; }, 'x'],
    ['DateEngaged', 'The contract start date, as year/month/day.', '2025/11/01', null, 'x'],
    ['RatePerDay', 'Leave open. Payroll completes it.', '0.0000', null],
    ['RatePerHour', 'Leave open. Payroll completes it.', '0.0000', null],
    ['StreetNumber', 'House or street number, if there is one.', '1871', function (p) { return address(p)[0]; }, 'x'],
    ['StreetFarmName', 'Street, farm or village only. The full address from the application is shown here: move the suburb and town to their own columns.',
      'RHODES STREET', function (p) { return address(p)[1]; }, 'x'],
    ['SuburbDistrict', 'Suburb, location or district.', 'MOUNT PLEASANT', null, 'x'],
    ['CityTown', 'City or nearest town.', 'CAPE TOWN', null, 'x'],
    ['Province', 'Filled in.', 'WESTERN CAPE', function () { return 'EASTERN CAPE'; }],
    ['PostalCode', '4 digits.', '6001', null, 'x'],
    ['Bank Account Holder Name', 'Exactly as on the bank letter.', 'MR D WEST', null, 'x'],
    ['BankID', 'Name of the bank.', 'CAPITEC', null, 'x'],
    ['AccountNo', 'Exactly as on the bank letter, with any zeros in front.', '0000000000', null, 'x'],
    ['BankBranchID', 'Branch code on the bank letter.', '470010', null, 'x'],
    ['CELL', '10 digits. Filled in.', '0677413989', function (p) { return p.cell; }, 'x'],
    ['MAIL', 'Email address, if there is one.', 'email@emailaddress.co.za', function (p) { return p.email; }],
    ['Income  Tax No. (if applicable)', 'Only if the person has one.', '', null]
  ];
  function up(v) { return String(v || '').replace(/\s+/g, ' ').trim().toUpperCase(); }
  /** [number, the rest]: only a number at the very start counts as the street number. */
  function address(p) {
    var a = up(p.address), m = /^(\d{1,6}[A-Z]?)[\s,]+(\D.*)$/.exec(a);
    return m ? [m[1], m[2]] : ['', a];
  }

  /** For buildXlsx() of the website: the sheet to complete, and a second one that explains each column. */
  function sheet(people, institution) {
    var headers = COLUMNS.map(function (c) { return c[0]; });
    var blank = headers.map(function () { return ''; });
    var rows = [blank.slice()].concat(people.map(function (p) {
      return COLUMNS.map(function (c) { return (c[3] && c[3](p)) || ''; });
    }));
    rows[0][0] = '(SBFS to assign)';
    var asked = { StreetNumber: 1, StreetFarmName: 1 };   // always to be checked, also when filled in
    return {
      title: 'Payroll onboarding', scope: institution, sheet: 'Onboarding', top: [['Onboarding information form'], []], headers: headers, rows: rows, filter: false,
      style: function (value, r, c) { return r > 0 && COLUMNS[c][4] && (!value || asked[headers[c]]) ? 4 : 5; },   // 4: yellow, 5: text
      widths: headers.map(function (h, c) {
        return Math.min(60, rows.reduce(function (w, r) { return Math.max(w, String(r[c]).length + 3); }, Math.max(h.length + 3, COLUMNS[c][4] ? 18 : 0)));
      }),
      after: [{ sheet: 'Guide', headers: ['Column', 'What to type', 'Example'], filter: false, wrap: [true, true, true], widths: [32, 70, 28],
        rows: COLUMNS.map(function (c) { return [c[0], c[1], c[2]]; }) }]
    };
  }

  /* ---------- the instructions ---------- */
  // who: { name, people, institutions (only for the district's own copy) }. Logos: /Im1 the department, /Im2 Coega.
  function instructions(doc, widthOf, logos, who) {
    var L = 48, R = doc.width - 48, y = 34, lh = 44;
    doc.image(L, y, lh * logos.w / logos.h, lh, 'Im1');
    var ch = 62, cw = ch * logos.partner.w / logos.partner.h;
    doc.image(R - cw, y - 9, cw, ch, 'Im2');
    y += lh + 12;
    doc.rect(L, y, R - L, 3, '#ffd21f');
    y += 25;
    doc.text(L, y, 'EPWP General Workers: complete and return this pack', 16, true, GREEN);
    y += 18;
    var para = function (text, size, bold, x, gap) {
      wrap(doc, widthOf, text, size, bold, R - x).forEach(function (t) { doc.text(x, y, t, size, bold, INK); y += size * 1.32; });
      y += gap || 0;
    };
    if (who) para(who.name + ': ' + who.people + (who.people === 1 ? ' person' : ' people') +
      (who.institutions ? ', ' + who.institutions + (who.institutions === 1 ? ' institution' : ' institutions') : ''), 11, true, L, 3);
    para('This pack is for the people selected as EPWP General Workers. Each institution has its own folder with the three documents below. ' +
      'Please complete all three for everybody and return them together.', 10, false, L, 3);

    var section = function (n, title, how, list) {
      y += 6;
      doc.rect(L, y, R - L, 19, '#e9f3ec');
      doc.text(L + 8, y + 13.5, n + '  ' + title, 11, true, GREEN);
      doc.text(R - 8, y + 13.5, how, 10, true, INK, 'right');
      y += 33;
      list.forEach(function (t) {
        doc.rect(L + 9, y - 5, 3, 3, INK);
        para(t, 10, false, L + 20, 2.5);
      });
    };
    section('1.', 'Contract of employment', 'One for each person', [
      'Check the name, ID number and address. If something is wrong, tell the District Office before anyone signs.',
      'Somebody on the spreadsheet without a contract in the folder? Their contract was already sent or signed.',
      'Print two copies: one for the employee and one to return.',
      'Complete the open spaces, such as languages, grant, and the contract start and finish dates.',
      'Explain the contract and the conditions of service in a language the person understands.',
      'The employee, the employer and two witnesses sign. The employer and the employee also initial every page.']);
    section('2.', 'Bank form (Information For Employee Wages)', 'One for each person', [
      'The name, ID number and address are filled in. The employee completes the bank details and signs.',
      'Attach a bank confirmation letter. If there is no letter, the bank must stamp the form.',
      'Accounts Contact Person: the person at your institution who can answer questions about the form.']);
    section('3.', 'Payroll spreadsheet', 'One for each institution', [
      'It lists everybody selected at the institution. Complete the yellow cells. The Guide sheet explains each column.',
      'Copy the bank details exactly from the bank letter or the stamped form.',
      'Leave EmployeeCode, RatePerDay and RatePerHour open.',
      'Do not add, remove or move columns. Save it as an Excel file, not as CSV, so that no zeros are lost.']);
    section('4.', 'Return the pack', 'Return by: ____________________', [
      'Institution: send the signed contracts, the bank forms with bank letters, and the one completed spreadsheet to your District Office.',
      'District Office: check that nothing is missing. Upload the signed contract and the bank documents of each person on the EPWP system ' +
        '(Appointed tab, Employee documents). Then send the completed spreadsheets to the provincial EPWP office.']);
    y += 4;
    var note = 'Keep this information safe. The pack holds ID numbers, home addresses and bank details. Share it only with the people who need it ' +
      'for the appointment, and never in a WhatsApp group.';
    var lines = wrap(doc, widthOf, note, 10, true, R - L - 20);
    doc.rect(L, y, R - L, lines.length * 13.2 + 12, '#fff6cf');
    y += 17;
    lines.forEach(function (t) { doc.text(L + 10, y, t, 10, true, INK); y += 13.2; });
    doc.text(L, doc.height - 30, 'Eastern Cape Department of Health, EPWP General Worker Project', 8, false, '#4d5f54');
    return y;
  }

  window.EPWPPack = { bankForm: bankForm, sheet: sheet, instructions: instructions };
})();
