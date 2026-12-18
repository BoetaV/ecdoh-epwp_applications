/**
 * EPWP General Worker applications - Google Sheets backend.
 *
 * This script is bound to the Google Sheet that stores the applications
 * (Extensions > Apps Script). Deploy it as a Web App:
 *   Execute as: Me        Who has access: Anyone
 * and paste the /exec URL into assets/config.js on the website.
 *
 * Applications arrive in two ways, both saved to the "Applications" tab:
 *   - Online: applicants fill in the public form themselves.
 *   - Captured: District Office staff sign in and capture paper applications.
 *     Staff accounts are kept in the "Users" tab and managed from the EPWP
 *     menu in the spreadsheet (passwords are stored hashed, never as text).
 *
 * Staff accounts: capturers request an account on the website and choose
 * their own password. The request arrives in the Users tab as "Pending" and
 * the spreadsheet owner gets an email. The administrator approves it with
 * EPWP > Approve account requests once the signed paper Capturer
 * Registration Form has been received; the approval is recorded for audit.
 *
 * Staff access: a user with a district (for example "Amathole District") can
 * only capture, view and download applications whose applicant lives in that
 * district, whether they applied online or on paper. A "Provincial (all
 * districts)" user can capture, view and download everything. Every download
 * is recorded in the "Downloads" tab. The staff dashboard (counts only)
 * and the Selection screens follow the same rules.
 *
 * Supporting documents are saved to Google Drive, in a folder called
 * "EPWP Applications - Supporting Documents" next to this spreadsheet, with
 * one sub-folder per district. Each row in the sheet links to its files.
 * Run setup() once after pasting this code so that Google asks for permission
 * to use Drive.
 */

var SHEET_NAME = 'Applications';
var USERS_SHEET = 'Users';
var FOLDER_NAME = 'EPWP Applications - Supporting Documents';
var REF_PREFIX = 'EPWP-';
var TIME_ZONE = 'Africa/Johannesburg';
var MIN_AGE = 18;
var MAX_AGE = 45;
// Closing date and time (South African time) for ONLINE applications.
// Capturing of paper applications by staff is not affected.
var CLOSING = '2026-11-24T23:59:59+02:00';
var QUALIFICATIONS = ['Grade 10', 'N2', 'NC(V) Level 2'];

// Staff sign-in.
var SESSION_SECONDS = 6 * 60 * 60;   // a sign-in lasts 6 hours (the most Google allows)
var MAX_FAILED_LOGINS = 5;           // then the account is locked for LOCK_SECONDS
var LOCK_SECONDS = 15 * 60;
var HASH_ROUNDS = 500;

// Column order follows docs/databasefields.csv.
var FIELDS = [
  'Title', 'Name', 'Surname', 'SouthAfricanID', 'DateOfBirth', 'Gender',
  'DisabilityStatus', 'CurrentAddress', 'CellphoneNumber', 'AlternativeNumber',
  'EmailAddress', 'District', 'LocalMunicipality', 'NearestFacility',
  'MunicipalWardNo', 'HighestSchoolLevel', 'PracticalSkills', 'OtherSkills'
];

// Supporting documents: one uploaded file each, stored as a link in the sheet.
var DOCUMENTS = ['IDCopy', 'QualificationCopy'];
var DOCUMENT_HEADERS = ['ID Document (link)', 'Proof of Results (link)'];
var DOCUMENT_FILE_LABELS = { IDCopy: 'ID', QualificationCopy: 'Results' };

// How each application arrived, and who captured it. Added after the first
// version of the sheet, so these columns come last.
var CAPTURE_HEADERS = ['Channel', 'Captured By', 'Captured By District', 'Date Received', 'Received At', 'Paper Documents'];

// The districts, as stored in an application (the "District" column), with
// the name people see. Staff accounts use the display name.
var DISTRICTS = [
  ['Alfred Nzo District', 'Alfred Nzo District'],
  ['Amathole District', 'Amathole District'],
  ['Buffalo City Metro', 'Buffalo City Metro'],
  ['Chris Hani District', 'Chris Hani District'],
  ['Joe Gqabi District', 'Joe Gqabi District'],
  ['N Mandela Bay MM', 'Nelson Mandela Bay Metro'],
  ['OR Tambo District', 'OR Tambo District'],
  ['Sarah Baartman District', 'Sarah Baartman District']
];
var PROVINCIAL = 'Provincial (all districts)';
var DISTRICT_NAMES = {};
DISTRICTS.forEach(function (d) { DISTRICT_NAMES[d[0]] = d[1]; });
var PAGE_SIZE = 50;
var DOWNLOADS_SHEET = 'Downloads';
// Every supporting document opened through the website (who, when, which), for POPIA.
var DOC_VIEWS_SHEET = 'Document Views';
var DOC_VIEWS_HEADERS = ['Timestamp', 'Username', 'Name', 'Access', 'Reference', 'Applicant', 'Document'];
var DOWNLOAD_HEADERS = ['Timestamp', 'Username', 'Name', 'Access', 'Downloaded', 'Filters', 'Rows'];

// Columns of the Excel download, in order: [heading in Excel, column in the Applications tab].
var EXPORT_COLUMNS = [
  ['Reference', 'Reference'], ['Received (date and time)', 'Timestamp'], ['How applied', 'Channel'],
  ['Title', 'Title'], ['First name(s)', 'Name'], ['Surname', 'Surname'], ['ID number', 'SouthAfricanID'],
  ['Date of birth', 'DateOfBirth'], ['Gender', 'Gender'], ['Disability', 'DisabilityStatus'],
  ['Home address', 'CurrentAddress'], ['Cellphone', 'CellphoneNumber'], ['Alternative number', 'AlternativeNumber'],
  ['Email', 'EmailAddress'], ['District', 'District'], ['Local municipality', 'LocalMunicipality'],
  ['Ward', 'MunicipalWardNo'], ['Nearest facility', 'NearestFacility'], ['Qualification', 'HighestSchoolLevel'],
  ['Practical skills', 'PracticalSkills'], ['Other skills', 'OtherSkills'], ['Consent', 'Consent'],
  ['Paper form received on', 'Date Received'], ['Handed in at', 'Received At'], ['Paper documents', 'Paper Documents'],
  ['Captured by', 'Captured By'], ['Captured by district', 'Captured By District'],
  ['ID document', 'ID Document (link)'], ['Proof of results', 'Proof of Results (link)']
];
var FILE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
var MAX_FILE_BYTES = 4 * 1024 * 1024;

var HEADERS = ['Timestamp', 'Reference'].concat(FIELDS).concat(['Consent'])
  .concat(DOCUMENT_HEADERS).concat(CAPTURE_HEADERS);
// The first seven columns are used for signing in; the rest record the
// account request and its approval.
var USER_HEADERS = ['Username', 'Full name', 'District', 'Active', 'Password hash', 'Salt', 'Last sign-in',
  'Title', 'Persal number', 'Job title', 'Office', 'Work phone', 'Cellphone', 'Email',
  'Requested on', 'Paper form received', 'Approved by', 'Approved on', 'Selection access', 'Upload access',
  'Local municipality', 'Institution', 'User admin'];
// Every change made to an account on the website's Users page (approve, decline, reset, rights), for audit.
var USER_LOG_SHEET = 'User Accounts Log';
var USER_LOG_HEADERS = ['Timestamp', 'By', 'Username', 'Action', 'Detail'];
// The website address of the Users page, where the user administrators deal with account requests.
var USERS_PAGE = 'https://boetav.github.io/ecdoh-epwp_applications/#users';
// Requests declined before this day are left off the Users page (they stay in the Sheet).
var USERS_DECLINED_SHOWN_FROM = new Date(2026, 11, 14);
var UCOL = {};
USER_HEADERS.forEach(function (h, i) { UCOL[h] = i + 1; });
var PENDING = 'Pending';
var MAX_PENDING = 100;               // refuse new requests while this many are waiting
var MIN_PASSWORD = 8;
// Who is emailed about new account requests. Empty means the spreadsheet owner.
var ADMIN_EMAIL = '';
var SIGN_IN_PAGE = 'https://boetav.github.io/ecdoh-epwp_applications/capture.html';

var REQUIRED = [
  'Title', 'Name', 'Surname', 'SouthAfricanID', 'DateOfBirth', 'Gender',
  'DisabilityStatus', 'CurrentAddress', 'CellphoneNumber', 'District',
  'LocalMunicipality', 'NearestFacility', 'MunicipalWardNo',
  'HighestSchoolLevel', 'PracticalSkills'
];

/* =====================================================================
 * Spreadsheet menu and set-up
 * ===================================================================== */

/**
 * Run this once from the Apps Script editor. It creates the sheets and the
 * Drive folder, and makes Google ask for the permissions the script needs.
 */
function setup() {
  var sheet = getSheet_();
  getUsersSheet_();
  var folder = getFolder_();
  SpreadsheetApp.getActiveSpreadsheet().toast(
    'Sheets "' + sheet.getName() + '" and "' + USERS_SHEET + '", and Drive folder "' + folder.getName() + '" are ready.');
}

/** Adds an EPWP menu to the spreadsheet. */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('EPWP')
    .addItem('Open supporting documents folder', 'showDocumentsFolder')
    .addItem('Open employee documents folders (contracts, bank, registers)', 'showEmployeeFolders')
    .addSeparator()
    .addItem('Approve account requests', 'approveRequests')
    .addItem('Add a capturing user', 'addUser')
    .addItem("Reset a user's password", 'resetPassword')
    .addSeparator()
    .addSubMenu(SpreadsheetApp.getUi().createMenu('Import a list')
      .addItem('1. Open the Import tab', 'openImportTab')
      .addItem('2. Check the list (changes nothing)', 'checkImport')
      .addItem('3. Import the ready rows into Applications', 'runImport')
      .addItem('Clear the Import tab for a new list', 'clearImportTab'))
    .addSeparator()
    .addSubMenu(SpreadsheetApp.getUi().createMenu('Selector dashboard')
      .addItem('Refresh now', 'refreshSelectorDashboard')
      .addItem('Refresh every hour automatically', 'startDashboardRefresh')
      .addItem('Stop the hourly refresh', 'stopDashboardRefresh'))
    .addToUi();
}

function showDocumentsFolder() {
  var url = getFolder_().getUrl();
  var html = HtmlService.createHtmlOutput(
    '<p style="font-family:Arial,sans-serif">The supporting documents are in Google Drive, one folder per district.</p>' +
    '<p style="font-family:Arial,sans-serif"><a href="' + url + '" target="_blank">Open the documents folder</a></p>')
    .setWidth(380).setHeight(130);
  SpreadsheetApp.getUi().showModalDialog(html, 'Supporting documents');
}

/** Menu: the three employee document folders (made now if they are not there yet), to open and to share. */
function showEmployeeFolders() {
  var links = withLock_(function () {
    return Object.keys(EMP_FOLDERS).map(function (k) {
      return '<li><a href="' + empFolder_(k).getUrl() + '" target="_blank">' + EMP_FOLDERS[k] + '</a></li>';
    }).join('');
  });
  var html = HtmlService.createHtmlOutput('<div style="font-family:Arial,sans-serif;font-size:14px">' +
    '<p>The employee documents are in Google Drive, in three folders:</p><ul>' + links + '</ul>' +
    '<p>To let Coega download from a folder: open it, choose <b>Share</b>, add each person by email address as ' +
    '<b>Viewer</b>, and keep General access on <b>Restricted</b>. The folders hold ID numbers and bank details, ' +
    'so never use "Anyone with the link".</p></div>').setWidth(460).setHeight(290);
  SpreadsheetApp.getUi().showModalDialog(html, 'Employee documents');
}

/** Menu: create a staff account and show its first password once. */
function addUser() {
  var ui = SpreadsheetApp.getUi();
  var username = askText_(ui, 'Add a capturing user (1 of 3)',
    'Username for signing in (letters, numbers, dots or dashes, no spaces). For example: nomsa.dlamini');
  if (username === null) return;
  username = username.toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    ui.alert('That username cannot be used. Use 3 to 40 letters, numbers, dots or dashes, with no spaces.');
    return;
  }
  if (findUser_(username)) {
    ui.alert('The username "' + username + '" already exists. Use "Reset a user\'s password" for an existing user.');
    return;
  }
  var fullName = askText_(ui, 'Add a capturing user (2 of 3)', 'Full name of the person. For example: Nomsa Dlamini');
  if (fullName === null) return;
  var district = askDistrict_(ui);
  if (district === null) return;

  var password = newPassword_();
  var salt = Utilities.getUuid();
  appendUser_({
    'Username': username, 'Full name': safeCell_(fullName), 'District': safeCell_(district), 'Active': 'Yes',
    'Password hash': hashPassword_(password, salt), 'Salt': salt,
    'Approved by': adminName_() + ' (added by administrator)', 'Approved on': new Date()
  });
  showPassword_(ui, 'User added', username, password);
}

/** Menu: go through the account requests that are waiting, one at a time. */
function approveRequests() {
  var ui = SpreadsheetApp.getUi();
  var sheet = getUsersSheet_();
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, USER_HEADERS.length).getDisplayValues();
  var pending = [];
  rows.forEach(function (r, i) { if (String(r[UCOL.Active - 1]).trim() === PENDING) pending.push({ row: i + 2, v: r }); });
  if (!pending.length) {
    ui.alert('Account requests', 'There are no account requests waiting for approval.', ui.ButtonSet.OK);
    return;
  }
  var approved = 0, declined = 0;
  for (var i = 0; i < pending.length; i++) {
    var v = pending[i].v;
    var get = function (h) { return v[UCOL[h] - 1]; };
    var answer = ui.alert('Account request ' + (i + 1) + ' of ' + pending.length,
      get('Title') + ' ' + get('Full name') + '\n' +
      'Username: ' + get('Username') + '\n' +
      'Access requested: ' + get('District') + '\n' +
      'Persal number: ' + get('Persal number') + '\n' +
      'Job title: ' + get('Job title') + '\n' +
      'Office: ' + get('Office') + '\n' +
      'Cellphone: ' + get('Cellphone') + '   Work phone: ' + (get('Work phone') || '-') + '\n' +
      'Email: ' + get('Email') + '\n' +
      'Requested on: ' + get('Requested on') + '\n\n' +
      'Only approve once you have the signed paper Capturer Registration Form, approved by the supervisor.\n\n' +
      'YES = approve (records that the paper form was received)\n' +
      'NO = decline\n' +
      'CANCEL = decide later',
      ui.ButtonSet.YES_NO_CANCEL);
    if (answer === ui.Button.CANCEL || answer === ui.Button.CLOSE) break;
    var r = pending[i].row;
    if (answer === ui.Button.YES) {
      sheet.getRange(r, UCOL.Active).setValue('Yes');
      sheet.getRange(r, UCOL['Paper form received']).setValue('Yes');
      approved++;
    } else {
      sheet.getRange(r, UCOL.Active).setValue('No');
      declined++;
    }
    sheet.getRange(r, UCOL['Approved by']).setValue(adminName_() + (answer === ui.Button.YES ? '' : ' (declined)'));
    sheet.getRange(r, UCOL['Approved on']).setValue(new Date());
  }
  ui.alert('Account requests', approved + ' approved, ' + declined + ' declined. ' +
    'Approved capturers can now sign in at ' + SIGN_IN_PAGE + ' with the username and password they chose. ' +
    'Let them know they have been approved.', ui.ButtonSet.OK);
}

function adminName_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail(); } catch (err) { /* ignore */ }
  return email || 'Administrator';
}

/** Adds a row to the Users tab from an object keyed by column heading. */
function appendUser_(values) {
  var sheet = getUsersSheet_();
  var row = sheet.getLastRow() + 1;
  sheet.getRange(row, 1, 1, USER_HEADERS.length).setNumberFormat('@');
  [UCOL['Last sign-in'], UCOL['Requested on'], UCOL['Approved on']].forEach(function (c) {
    sheet.getRange(row, c).setNumberFormat('yyyy-mm-dd hh:mm');
  });
  sheet.getRange(row, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS.map(function (h) {
    return values[h] === undefined ? '' : values[h];
  })]);
  return row;
}

/** Menu: give an existing user a new password (also unlocks the account). */
function resetPassword() {
  var ui = SpreadsheetApp.getUi();
  var username = askText_(ui, "Reset a user's password", 'Username of the person:');
  if (username === null) return;
  var user = findUser_(username.toLowerCase());
  if (!user) {
    ui.alert('There is no user called "' + username + '". Check the Users tab.');
    return;
  }
  var password = newPassword_();
  var salt = Utilities.getUuid();
  var sheet = getUsersSheet_();
  sheet.getRange(user.row, UCOL['Password hash'], 1, 2).setValues([[hashPassword_(password, salt), salt]]);
  CacheService.getScriptCache().remove('fail:' + user.username);
  showPassword_(ui, 'Password reset', user.username, password);
}

/** Asks for one of the districts, or provincial access, by number. */
function askDistrict_(ui) {
  var choices = DISTRICTS.map(function (d) { return d[1]; }).concat([PROVINCIAL]);
  var list = choices.map(function (name, i) { return (i + 1) + '. ' + name; }).join('\n');
  var answer = askText_(ui, 'Add a capturing user (3 of 3)',
    'Which applications may this person capture and see? Type the number:\n\n' + list +
    '\n\nA district user only sees applicants who live in that district. ' +
    'Provincial users (for example Head Office) see everyone.');
  if (answer === null) return null;
  var n = Number(answer);
  if (!(n >= 1 && n <= choices.length && Math.floor(n) === n)) {
    ui.alert('Please type a number from 1 to ' + choices.length + '. The user was not added.');
    return null;
  }
  return choices[n - 1];
}

function askText_(ui, title, prompt) {
  var answer = ui.prompt(title, prompt, ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return null;
  var text = answer.getResponseText().replace(/\s+/g, ' ').trim();
  if (!text) { ui.alert('Nothing was entered, so nothing was changed.'); return null; }
  return text;
}

function showPassword_(ui, title, username, password) {
  ui.alert(title,
    'Give these sign-in details to the user:\n\n' +
    'Username: ' + username + '\nPassword: ' + password + '\n\n' +
    'Write the password down now. It is stored in coded form and cannot be shown again. ' +
    'The user signs in at ' + SIGN_IN_PAGE + '. ' +
    'If it is lost, use "Reset a user\'s password".\n\n' +
    'To stop someone signing in, change "Active" to No in the Users tab. ' +
    'To change what someone can see, pick a different District in the Users tab.',
    ui.ButtonSet.OK);
}

/* =====================================================================
 * Importing a list that was captured somewhere else (for example in Excel)
 *
 * The list is pasted into the "Import" tab with its headings in row 1.
 * Columns are recognised by their heading; other columns are ignored.
 * "Check" fills in the result columns without changing anything; "Import"
 * adds the ready rows to Applications as captured paper applications.
 * Rules:
 *  - Cellphone numbers that lost their leading 0 get it back.
 *  - ID numbers that lost their leading 0 (born 2000 to 2009) get it back,
 *    but only when the age in the list agrees with the date in the ID.
 *  - ID numbers that are not valid are rejected, as are people outside the
 *    age range, and anyone whose ID number is already in Applications or
 *    earlier in the same list.
 *  - Gender F/M becomes Female/Male. A missing gender is taken from the ID
 *    number (digits 7 to 10: 0000-4999 female, 5000-9999 male).
 *  - The local municipality comes from a municipality column, or else from
 *    the institution (facility) in the facility list.
 *  - The qualification is kept as captured (tidied up). It is not checked
 *    against the qualifications offered on the online form.
 * ===================================================================== */

var IMPORT_SHEET = 'Import';
var IMPORT_RESULTS = ['Import status', 'Reference', 'ID number used', 'Cellphone used',
  'District used', 'Local municipality used', 'Facility used', 'Notes'];
var IMPORT_TEMPLATE = ['Title', 'Name', 'Surname', 'Identity No.', 'Age', 'Gender', 'Disability',
  'Contact No.', 'Alternative No.', 'Email', 'Address', 'District', 'Local Municipality', 'Institution',
  'Ward', 'Qualification', 'Qualification Attached (Yes/No)', 'ID Attached (Yes/No)', 'Date Received'];
// Headings recognised in the Import tab, in lower case with only letters and digits.
// When two columns have recognised headings for the same thing, the first one is used.
var IMPORT_ALIASES = {
  Title: ['title'],
  Name: ['name', 'names', 'firstname', 'firstnames', 'fullnames', 'forenames'],
  Surname: ['surname', 'lastname'],
  SouthAfricanID: ['identityno', 'identitynumber', 'idno', 'idnumber', 'id', 'said', 'southafricanid', 'rsaid', 'rsaidnumber'],
  Age: ['age'],
  Gender: ['gender', 'sex'],
  DisabilityStatus: ['disability', 'disabilitystatus', 'disabled'],
  CellphoneNumber: ['contactno', 'contactnumber', 'cellphone', 'cellphonenumber', 'cellno', 'cellnumber', 'cell',
    'phone', 'telephone', 'telno', 'mobile'],
  AlternativeNumber: ['alternativeno', 'alternativenumber', 'altno', 'alternativecontact'],
  EmailAddress: ['email', 'emailaddress'],
  CurrentAddress: ['address', 'homeaddress', 'currentaddress', 'residentialaddress'],
  District: ['district', 'districtmetro'],
  LocalMunicipality: ['localmunicipality', 'municipality', 'lm'],
  NearestFacility: ['institution', 'facility', 'nearestfacility', 'hospital', 'clinic'],
  MunicipalWardNo: ['ward', 'wardno', 'wardnumber', 'municipalwardno'],
  HighestSchoolLevel: ['qualification', 'highestqualification', 'highestschoollevel'],
  PracticalSkills: ['practicalskills', 'skills'],
  OtherSkills: ['otherskills'],
  DateReceived: ['datereceived', 'received', 'datesubmitted'],
  QualificationAttached: ['qualificationattached', 'resultsattached'],
  IDAttached: ['idattached', 'idcopyattached', 'idcopy']
};
var IMPORT_COLOURS = { Ready: '#d9f2e3', Imported: '#a8dcbf', Rejected: '#f8d0cc', Duplicate: '#fde3b3',
  'Change institution': '#d6e6fb', 'Institution changed': '#a9c8f0' };

// BEGIN UNITS (generated by tools/build_units.py - do not edit by hand)
var UNITS = {"Alfred Nzo District":{"Matatiele Local Municipality":["Khotsong Hospital","Maluti CHC","Tayler Bequest Matatiele Hosp"],"Ntabankulu Local Municipality":["Tabankulu CHC","Sipetu Hosp","Meje CHC"],"Umzimvubu Local Municipality":["Madzikane Kazulu Hospital","Mt Ayliff Hosp"],"Winnie Madikizela-Mandela Local Municipality":["St Patricks/ORATH","Greenville Hosp"]},"Amathole District":{"Amahlathi Local Municipality":["Stutterheim Hospital","SS Gida Hosp","Tower Hospital"],"Enoch Mgijima Local Municipality":["Cathcart Hosp"],"Great Kei Local Municipality":["Komga Hosp"],"Mbhashe Local Municipality":["Idutywa Village CHC","Willowvale CHC","Xhora CHC","Madwaleni Hosp"],"Mnquma Local Municipality":["Butterworth Hospital","Nqamakwe CHC","Tafalofefe Hosp"],"Ngqushwa Local Municipality":["Nompumelelo Hosp"],"Raymond Mhlaba Local Municipality":["Adelaide Hosp","Bedford Hosp","Middledrift CHC","Victoria Hospital","Fort Beaufort Hosp"]},"Buffalo City Metro":{"Buffalo City Metropolitan Municipality":["Bhisho Hospital","D Village CHC","Dimbaza CHC","Empilweni Gompo CHC","Grey Hospital","Mt Coke CHC","Nkqubela Hospital","Nontyatyambo CHC","Head Office"]},"Chris Hani District":{"Emalahleni Local Municipality":["Indwe Hosp","Dordrecht Hosp"],"Engcobo Local Municipality":["All Saints Hospital","Ngcobo CHC","Z Dalasile CHC"],"Enoch Mgijima Local Municipality":["Frontier Hospital","Martje Venter Hospital","Glen Grey Hospital","Komani Hospitals","Kuyasa CHC","Ngonyama CHC","Nomzamo CHC","Thornhill CHC","Whittlesea CHC","Wilhelm Stahl","Hewu Hospital","Sterkstroom Hosp"],"Intsika Yethu Local Municipality":["Cofimvaba Hosp"],"Inxuba Yethemba Local Municipality":["Cradock Hosp","Molteno Hosp"],"Sakhisizwe Local Municipality":["Cala Hosp","Elliot Hosp"]},"Joe Gqabi District":{"Elundini Local Municipality":["Maclear Hospital","Taylor Bequest Elundini"],"Senqu Local Municipality":["Jamestown Hosp","Lady Grey Hosp"],"Walter Sisulu Local Municipality":["Alwal North Hospital","Cloete Jourbet","Empilisweni Hospital","Burgersdorp Hosp","Steynsbyurg Hosp","Umlamli Hosp"]},"N Mandela Bay MM":{"Nelson Mandela Bay Metropolitan Municipality":["Gqebera CHC","Central CHC","Korsten CHC","Kwazakhele CHC","L Bam CHC","Motherwell CHC","New Brighton CHC","Rosedale CHC","West End CHC","Uitenhage Hosp"]},"OR Tambo District":{"Ingquza Hill Local Municipality":["Holy Cross Hosp","Flagstaff CHC"],"Mhlontlo Local Municipality":["St Lucy's Hosp","Qumbu CHC","N Knight Hosp"],"King Sabata Dalindyebo Local Municipality":["Baziya CHC","Mqanduli CHC","Viedgesville CHC","Ngangelizwe CHC","Canzibe Hosp","St Elizabeth Hospital","Mbekweni CHC","Ngcwanguba CHC"],"Nyandeni Local Municipality":["Makhotyana CHC","Dr Malizo Mphehle","St Barnabas Hospital","Mhlakulo CHC","Zithulele Hospital","Isilimela Hosp"],"Port St Johns Local Municipality":["Bambisana Hosp","Port St Johns CHC","Tombo CHC"]},"Sarah Baartman District":{"Kou Kamma Local Municipality":["BJ Vorster Hospital","Joubertina CHC"],"Blue Crane Route Local Municipality":["Andries Vosloo Hospital"],"Dr Beyers Naudé Local Municipality":["Willowmore Hospital","Midland Hospital","Aberdeen Hospital","SAWAS Hospital (Jansenville)"],"Ndlambe Local Municipality":["Port Alfred Hospital"],"Sundays River Valley Local Municipality":["Sundays Valley Hospital"],"Makana Local Municipality":["Settlers Hospital"]}};
// END UNITS

// BEGIN ALLOCATIONS (generated by tools/build_allocations.py - do not edit by hand)
// [district, institution, posts, facility on the application form, local municipality,
// takes applications from (a nearby facility on the form), note]
var ALLOCATIONS = [["Alfred Nzo District","Khotsong Hospital",6,"Khotsong Hospital","Matatiele Local Municipality","",""],["Alfred Nzo District","Madzikane Kazulu Hospital",8,"Madzikane Kazulu Hospital","Umzimvubu Local Municipality","",""],["Alfred Nzo District","Maluti CHC",3,"Maluti CHC","Matatiele Local Municipality","",""],["Alfred Nzo District","St Patricks/ORATH",8,"St Patricks/ORATH","Winnie Madikizela-Mandela Local Municipality","",""],["Alfred Nzo District","Tabankulu CHC",3,"Tabankulu CHC","Ntabankulu Local Municipality","",""],["Alfred Nzo District","Tayler Bequest Matatiele Hospital",6,"Tayler Bequest Matatiele Hosp","Matatiele Local Municipality","",""],["Alfred Nzo District","Greenville Hosp",6,"Greenville Hosp","Winnie Madikizela-Mandela Local Municipality","",""],["Alfred Nzo District","Mt Ayliff Hosp",6,"Mt Ayliff Hosp","Umzimvubu Local Municipality","",""],["Alfred Nzo District","Sipetu Hosp",6,"Sipetu Hosp","Ntabankulu Local Municipality","",""],["Amathole District","Butterworth Hospital",8,"Butterworth Hospital","Mnquma Local Municipality","",""],["Amathole District","Adelaide Hosp",6,"Adelaide Hosp","Raymond Mhlaba Local Municipality","",""],["Amathole District","Bedford Hosp",6,"Bedford Hosp","Raymond Mhlaba Local Municipality","",""],["Amathole District","Idutywa Village CHC",3,"Idutywa Village CHC","Mbhashe Local Municipality","",""],["Amathole District","Middledrift CHC",3,"Middledrift CHC","Raymond Mhlaba Local Municipality","",""],["Amathole District","Nqamakwe CHC",3,"Nqamakwe CHC","Mnquma Local Municipality","",""],["Amathole District","Stutterheim Hospital",6,"Stutterheim Hospital","Amahlathi Local Municipality","",""],["Amathole District","Victoria Hospital",6,"Victoria Hospital","Raymond Mhlaba Local Municipality","",""],["Amathole District","Willowvale CHC",3,"Willowvale CHC","Mbhashe Local Municipality","",""],["Amathole District","Xhora CHC",3,"Xhora CHC","Mbhashe Local Municipality","",""],["Amathole District","Tower Hospital",4,"Tower Hospital","Amahlathi Local Municipality","",""],["Amathole District","Cathcart Hosp",6,"Cathcart Hosp","Enoch Mgijima Local Municipality","",""],["Amathole District","Fort Beaufort Hosp",6,"Fort Beaufort Hosp","Raymond Mhlaba Local Municipality","",""],["Amathole District","Komga Hosp",6,"Komga Hosp","Great Kei Local Municipality","",""],["Amathole District","Madwaleni Hosp",8,"Madwaleni Hosp","Mbhashe Local Municipality","",""],["Amathole District","Nompumelelo Hosp",6,"Nompumelelo Hosp","Ngqushwa Local Municipality","",""],["Amathole District","SS Gida Hosp",6,"SS Gida Hosp","Amahlathi Local Municipality","",""],["Amathole District","Tafalofefe Hosp",6,"Tafalofefe Hosp","Mnquma Local Municipality","",""],["Buffalo City Metro","Bhisho Hospital",8,"Bhisho Hospital","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","D Village CHC",3,"D Village CHC","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","Dimbaza CHC",3,"Dimbaza CHC","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","Empilweni Gompo CHC",3,"Empilweni Gompo CHC","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","Mt Coke CHC",3,"Mt Coke CHC","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","Nkqubela Hospital",4,"Nkqubela Hospital","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","Nontyatyambo CHC",3,"Nontyatyambo CHC","Buffalo City Metropolitan Municipality","",""],["Buffalo City Metro","Cecilia Makiwane",8,"","Buffalo City Metropolitan Municipality","Nkqubela Hospital",""],["Buffalo City Metro","Frere Hospital",9,"","Buffalo City Metropolitan Municipality","Empilweni Gompo CHC",""],["Buffalo City Metro","Grey Hospital",6,"Grey Hospital","Buffalo City Metropolitan Municipality","",""],["Chris Hani District","All Saints Hospital",6,"All Saints Hospital","Engcobo Local Municipality","",""],["Chris Hani District","Glen Grey Hospital",6,"Glen Grey Hospital","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Cala Hosp",6,"Cala Hosp","Sakhisizwe Local Municipality","",""],["Chris Hani District","Komani Hospitals",6,"Komani Hospitals","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Kuyasa CHC",3,"Kuyasa CHC","Enoch Mgijima Local Municipality","Cofimvaba Hosp","Applicants who chose Kuyasa CHC get preference over those drawn from Cofimvaba Hosp to make up the numbers."],["Chris Hani District","Martje Venter Hospital",6,"Martje Venter Hospital","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Ngcobo CHC",3,"Ngcobo CHC","Engcobo Local Municipality","",""],["Chris Hani District","Ngonyama CHC",3,"Ngonyama CHC","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Nomzamo CHC",3,"Nomzamo CHC","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Thornhill CHC",3,"Thornhill CHC","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Whittlesea CHC",3,"Whittlesea CHC","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Wilhelm Stahl",1,"Wilhelm Stahl","Enoch Mgijima Local Municipality","","Only 1 application received: 5 of the 6 posts moved to Head Office (Buffalo City)."],["Chris Hani District","Z Dalasile CHC",3,"Z Dalasile CHC","Engcobo Local Municipality","",""],["Chris Hani District","Cofimvaba Hosp",6,"Cofimvaba Hosp","Intsika Yethu Local Municipality","",""],["Chris Hani District","Cradock Hosp",6,"Cradock Hosp","Inxuba Yethemba Local Municipality","",""],["Chris Hani District","Elliot Hosp",6,"Elliot Hosp","Sakhisizwe Local Municipality","",""],["Chris Hani District","Hewu Hospital",6,"Hewu Hospital","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Indwe Hosp",6,"Indwe Hosp","Emalahleni Local Municipality","",""],["Chris Hani District","Mjanyana Hosp",6,"","Engcobo Local Municipality","All Saints Hospital",""],["Chris Hani District","Frontier Hospital",8,"Frontier Hospital","Enoch Mgijima Local Municipality","",""],["Chris Hani District","Dordrecht Hosp",6,"Dordrecht Hosp","Emalahleni Local Municipality","",""],["Chris Hani District","Molteno Hosp",6,"Molteno Hosp","Inxuba Yethemba Local Municipality","",""],["Chris Hani District","Sterkstroom Hosp",6,"Sterkstroom Hosp","Enoch Mgijima Local Municipality","",""],["Buffalo City Metro","Head Office",10,"Head Office","Buffalo City Metropolitan Municipality","",""],["Joe Gqabi District","Alwal North Hospital",6,"Alwal North Hospital","Walter Sisulu Local Municipality","",""],["Joe Gqabi District","Cloete Jourbet",6,"Cloete Jourbet","Walter Sisulu Local Municipality","",""],["Joe Gqabi District","Empilisweni Hospital",6,"Empilisweni Hospital","Walter Sisulu Local Municipality","",""],["Joe Gqabi District","Burgersdorp Hosp",6,"Burgersdorp Hosp","Walter Sisulu Local Municipality","",""],["Joe Gqabi District","Maclear Hospital",6,"Maclear Hospital","Elundini Local Municipality","",""],["Joe Gqabi District","Steynsbyurg",6,"Steynsbyurg Hosp","Walter Sisulu Local Municipality","",""],["Joe Gqabi District","Taylor Bequest Elundini",6,"Taylor Bequest Elundini","Elundini Local Municipality","",""],["Joe Gqabi District","Jamestown Hosp",6,"Jamestown Hosp","Senqu Local Municipality","",""],["Joe Gqabi District","L Grey Hosp",6,"Lady Grey Hosp","Senqu Local Municipality","",""],["Joe Gqabi District","Umlamli Hosp",6,"Umlamli Hosp","Walter Sisulu Local Municipality","Empilisweni Hospital","Applicants who chose Umlamli Hosp get preference over those drawn from Empilisweni Hospital to make up the numbers."],["N Mandela Bay MM","Central CHC",3,"Central CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Gqebera CHC",3,"Gqebera CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Korsten CHC",3,"Korsten CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Kwazakhele CHC",3,"Kwazakhele CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","L Bam CHC",3,"L Bam CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Motherwell CHC",3,"Motherwell CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","New Brighton CHC",3,"New Brighton CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Dora Nginza Hospital",8,"","Nelson Mandela Bay Metropolitan Municipality","New Brighton CHC",""],["N Mandela Bay MM","Rosedale CHC",3,"Rosedale CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Elizabeth Donkin Hospital",4,"","Nelson Mandela Bay Metropolitan Municipality","Gqebera CHC",""],["N Mandela Bay MM","West End CHC",3,"West End CHC","Nelson Mandela Bay Metropolitan Municipality","",""],["N Mandela Bay MM","Livingstone Hospital",8,"","Nelson Mandela Bay Metropolitan Municipality","Korsten CHC",""],["N Mandela Bay MM","PE Provincial Hospital",9,"","Nelson Mandela Bay Metropolitan Municipality","Central CHC",""],["N Mandela Bay MM","Uitenhage Hosp",8,"Uitenhage Hosp","Nelson Mandela Bay Metropolitan Municipality","",""],["OR Tambo District","Baziya CHC",3,"Baziya CHC","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","Bambisana Hosp",6,"Bambisana Hosp","Port St Johns Local Municipality","",""],["OR Tambo District","Dr Malizo Mphehle",6,"Dr Malizo Mphehle","Nyandeni Local Municipality","",""],["OR Tambo District","Mthatha Regional Hospital",6,"","King Sabata Dalindyebo Local Municipality","Ngangelizwe CHC","2 of the 8 posts moved to Flagstaff CHC (Ingquza Hill)."],["OR Tambo District","Makhotyana CHC",3,"Makhotyana CHC","Nyandeni Local Municipality","",""],["OR Tambo District","Mbekweni CHC",3,"Mbekweni CHC","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","Mhlakulo CHC",3,"Mhlakulo CHC","Nyandeni Local Municipality","",""],["OR Tambo District","Mqanduli CHC",3,"Mqanduli CHC","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","Ngangelizwe CHC",3,"Ngangelizwe CHC","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","Ngcwanguba CHC",3,"Ngcwanguba CHC","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","Nelson Mandela Academic Hospital",6,"","King Sabata Dalindyebo Local Municipality","Ngangelizwe CHC","4 of the 10 posts moved to Flagstaff CHC (Ingquza Hill)."],["OR Tambo District","Port St Johns CHC",3,"Port St Johns CHC","Port St Johns Local Municipality","",""],["OR Tambo District","Qumbu CHC",3,"Qumbu CHC","Mhlontlo Local Municipality","",""],["OR Tambo District","Canzibe Hosp",6,"Canzibe Hosp","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","St Barnabas Hospital",6,"St Barnabas Hospital","Nyandeni Local Municipality","",""],["OR Tambo District","St Elizabeth Hospital",8,"St Elizabeth Hospital","King Sabata Dalindyebo Local Municipality","",""],["OR Tambo District","Tombo CHC",3,"Tombo CHC","Port St Johns Local Municipality","",""],["OR Tambo District","Zithulele Hospital",8,"Zithulele Hospital","Nyandeni Local Municipality","",""],["OR Tambo District","Holy Cross Hosp",6,"Holy Cross Hosp","Ingquza Hill Local Municipality","",""],["OR Tambo District","Flagstaff CHC",6,"Flagstaff CHC","Ingquza Hill Local Municipality","","6 posts moved from Mthatha Regional Hospital (2) and Nelson Mandela Academic Hospital (4)."],["OR Tambo District","Isilimela Hosp",6,"Isilimela Hosp","Nyandeni Local Municipality","",""],["OR Tambo District","N Knight Hosp",6,"N Knight Hosp","Mhlontlo Local Municipality","",""],["OR Tambo District","St Lucy's Hosp",6,"St Lucy's Hosp","Mhlontlo Local Municipality","",""],["Sarah Baartman District","Andries Vosloo Hospital",6,"Andries Vosloo Hospital","Blue Crane Route Local Municipality","",""],["Sarah Baartman District","Fort England Hospital",6,"","Makana Local Municipality","Settlers Hospital",""],["Sarah Baartman District","BJ Vorster Hospital",6,"BJ Vorster Hospital","Kou Kamma Local Municipality","",""],["Sarah Baartman District","Midland Hospital",6,"Midland Hospital","Dr Beyers Naudé Local Municipality","",""],["Sarah Baartman District","Port Alfred",6,"Port Alfred Hospital","Ndlambe Local Municipality","",""],["Sarah Baartman District","Settlers Hospital",6,"Settlers Hospital","Makana Local Municipality","",""],["Sarah Baartman District","Willowmore Hospital",6,"Willowmore Hospital","Dr Beyers Naudé Local Municipality","",""],["Sarah Baartman District","Sundays Valley Hospital",3,"Sundays Valley Hospital","Sundays River Valley Local Municipality","",""],["Sarah Baartman District","SAWAS Hospital (Jansenville)",3,"SAWAS Hospital (Jansenville)","Dr Beyers Naudé Local Municipality","",""],["Sarah Baartman District","Aberdeen Hospital",3,"Aberdeen Hospital","Dr Beyers Naudé Local Municipality","",""],["Sarah Baartman District","Joubertina CHC",3,"Joubertina CHC","Kou Kamma Local Municipality","",""]];
// Posts not yet given to an institution: [district, posts, duplicate line removed, same hospital as,
// reason, allocated to, allocated on]
var RESERVED_POSTS = [];
var TOTAL_POSTS = 611;
// Changes whenever the lists above change; the Sheet's Allocations tab is then replaced.
var ALLOCATIONS_VERSION = 'c686fb70cef7';
// END ALLOCATIONS

/** Menu: show (or create) the Import tab and explain how to use it. */
function openImportTab() {
  var sheet = getImportSheet_();
  sheet.activate();
  SpreadsheetApp.getUi().alert('Import a list',
    'Paste the list into the Import tab with its headings in row 1. You can paste over the example headings, ' +
    'or paste the rows under them.\n\n' +
    'Columns are recognised by their heading, for example: Name, Surname, Identity No., Age, Gender, ' +
    'Contact No., Disability, Address, District, Municipality, Institution, Qualification. Other columns are ignored.\n\n' +
    'Then choose EPWP > Import a list > 2. Check the list. Nothing is added until you choose ' +
    '3. Import the ready rows.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Menu: fill in the result columns without changing Applications. */
function checkImport() {
  var ui = SpreadsheetApp.getUi();
  var out = importList_(false, '');
  if (out.message) { ui.alert('Import a list', out.message, ui.ButtonSet.OK); return; }
  ui.alert('Import a list: check', importSummary_(out) +
    '\n\nSee the "Import status" and "Notes" columns in the Import tab. Fix rows in the list and check again, ' +
    'or choose 3. Import the ready rows.', ui.ButtonSet.OK);
}

/** Menu: add the ready rows to Applications. */
function runImport() {
  var ui = SpreadsheetApp.getUi();
  var check = importList_(false, '');
  if (check.message) { ui.alert('Import a list', check.message, ui.ButtonSet.OK); return; }
  if (!check.counts.Ready && !check.counts['Change institution']) {
    ui.alert('Import a list', importSummary_(check) + '\n\nThere are no rows ready to import or change.', ui.ButtonSet.OK);
    return;
  }
  var received = '';
  if (check.counts.Ready && !check.hasDateColumn) {
    var answer = ui.prompt('Import a list',
      'On what date were these paper applications received? Type it as yyyy-mm-dd, for example ' +
      Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd') + '. Leave it empty for today.', ui.ButtonSet.OK_CANCEL);
    if (answer.getSelectedButton() !== ui.Button.OK) return;
    received = answer.getResponseText().trim() || Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
    if (!importDate_(received)) { ui.alert('Please type the date as yyyy-mm-dd. Nothing was imported.'); return; }
    received = importDate_(received);
  }
  var sure = ui.alert('Import a list', importSummary_(check) + '\n\nImport the ' + check.counts.Ready +
    ' new row(s) into Applications, and change the institution of ' + check.counts['Change institution'] +
    ' applicant(s) already in Applications, now? Rejected and duplicate rows are left out.', ui.ButtonSet.YES_NO);
  if (sure !== ui.Button.YES) return;
  var out = importList_(true, received);
  if (out.message) { ui.alert('Import a list', out.message, ui.ButtonSet.OK); return; }
  ui.alert('Import a list: done', out.imported + ' application(s) were added to Applications, each with a reference number ' +
    '(see the Reference column in the Import tab), and ' + out.changed + ' applicant(s) got their institution from the list.\n\n' +
    importSummary_(out) + ' Every institution change is also in the Corrections tab.', ui.ButtonSet.OK);
}

/** Menu: empty the Import tab once a list has been imported. */
function clearImportTab() {
  var ui = SpreadsheetApp.getUi();
  var sure = ui.alert('Clear the Import tab',
    'This removes everything in the Import tab, including the import results. ' +
    'Applications that were imported stay in Applications. Download or copy the Import tab first ' +
    'if you want to keep the list of rejected rows. Clear it now?', ui.ButtonSet.YES_NO);
  if (sure !== ui.Button.YES) return;
  var sheet = getImportSheet_();
  sheet.clear();
  sheet.getRange(1, 1, 1, IMPORT_TEMPLATE.length).setValues([IMPORT_TEMPLATE])
    .setFontWeight('bold').setBackground('#fff3c4');
}

function importSummary_(out) {
  var c = out.counts;
  return c.Ready + ' new, ' + c['Change institution'] + ' institution to change, ' + c.Rejected + ' rejected, ' +
    c.Duplicate + ' duplicate or already correct' +
    (c.Imported ? ', ' + c.Imported + ' imported' : '') +
    (c['Institution changed'] ? ', ' + c['Institution changed'] + ' institution changed' : '') +
    ' (' + out.total + ' rows). See the Import Report tab.';
}

function getImportSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(IMPORT_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(IMPORT_SHEET);
    // Text format, so that numbers typed in keep their leading zeros.
    sheet.getRange(1, 1, sheet.getMaxRows(), IMPORT_TEMPLATE.length).setNumberFormat('@');
    sheet.getRange(1, 1, 1, IMPORT_TEMPLATE.length).setValues([IMPORT_TEMPLATE])
      .setFontWeight('bold').setBackground('#fff3c4');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Which column (0-based) holds each field, from the headings in row 1. */
function importColumns_(headings) {
  var cols = {};
  headings.forEach(function (h, i) {
    var key = String(h).toLowerCase().replace(/\(\s*yes\s*\/\s*no\s*\)/g, '').replace(/[^a-z0-9]/g, '');
    Object.keys(IMPORT_ALIASES).forEach(function (field) {
      if (cols[field] === undefined && IMPORT_ALIASES[field].indexOf(key) !== -1) cols[field] = i;
    });
  });
  return cols;
}

/**
 * Checks every row of the Import tab and writes the result columns. With
 * commit, the ready rows are added to Applications, and applicants who are
 * already in Applications with no institution, or another one, get the
 * institution in the list (nothing else of theirs is changed). Each change is
 * logged in the Corrections tab, and the Import Report tab is rewritten.
 */
function importList_(commit, receivedDate) {
  var sheet = getImportSheet_();
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 2) return { message: 'The Import tab is empty. Paste the list into it first, with its headings in row 1.' };
  var all = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var head = all[0].map(String);
  var resultCol = head.indexOf(IMPORT_RESULTS[0]);
  var hasResults = resultCol !== -1;
  if (!hasResults) resultCol = lastCol;
  var cols = importColumns_(head.slice(0, resultCol));
  if (cols.SouthAfricanID === undefined || cols.Surname === undefined) {
    return { message: 'The Import tab needs columns headed for the ID number (for example "Identity No.") and the ' +
      'surname. Check the headings in row 1.' };
  }

  ensureAllocationTabs_();   // takes the lock itself, so before ours
  var lock = null;
  if (commit) {
    lock = LockService.getScriptLock();
    try { lock.waitLock(30000); } catch (err) { return { message: 'The system is busy. Please try again in a minute.' }; }
  }
  try {
    var allocs = allocations_();
    var match = institutionMatcher_(allocs);
    var instNames = function (facility, district) {
      return match.all(facility, district).map(function (a) { return a.name; });
    };
    var apps = getSheet_();
    var appLast = apps.getLastRow();
    var C = function (h) { return HEADERS.indexOf(h) + 1; };
    var existing = {};
    var facCol = [], appDistricts = [];
    if (appLast >= 2) {
      var ids = apps.getRange(2, C('SouthAfricanID'), appLast - 1, 1).getDisplayValues();
      var refs = apps.getRange(2, C('Reference'), appLast - 1, 1).getDisplayValues();
      var names = apps.getRange(2, C('Name'), appLast - 1, 2).getDisplayValues();
      var chans = apps.getRange(2, C('Channel'), appLast - 1, 1).getDisplayValues();
      facCol = apps.getRange(2, C('NearestFacility'), appLast - 1, 1).getValues();
      appDistricts = apps.getRange(2, C('District'), appLast - 1, 1).getValues();
      ids.forEach(function (r, i) {
        var id = String(r[0]).replace(/\D/g, '');
        if (id && !existing[id]) {
          existing[id] = { ref: refs[i][0], index: i, name: names[i][0] + ' ' + names[i][1],
            channel: chans[i][0] === 'Captured' ? 'Paper' : 'Online' };
        }
      });
    }
    var sel = selections_();

    var now = new Date();
    var counts = { Ready: 0, Rejected: 0, Duplicate: 0, Imported: 0, 'Change institution': 0, 'Institution changed': 0 };
    var seen = {}, results = [], toAdd = [], total = 0, validIds = 0;
    var report = { changes: [], added: [], rejected: [], duplicates: [], same: [], noInstitution: [] };
    var who = 'Imported by ' + adminName_();
    var props = PropertiesService.getScriptProperties();
    var counter = Math.max(Number(props.getProperty('counter')) || 0, appLast - 1);
    var facChanged = false;
    var log = [];

    for (var i = 1; i < all.length; i++) {
      var row = all[i];
      var previous = hasResults ? row.slice(resultCol, resultCol + IMPORT_RESULTS.length) : [];
      var was = String(previous[0] || '');
      if (was === 'Imported' || was === 'Institution changed') {
        // Done earlier: leave it alone, but still catch a repeat of its ID further down.
        seen[String(previous[2]).replace(/\D/g, '')] = i + 1;
        counts[was]++; total++;
        results.push(previous.map(String));
        continue;
      }
      if (!row.slice(0, resultCol).some(function (v) { return String(v).trim() !== ''; })) {
        results.push(IMPORT_RESULTS.map(function () { return ''; }));
        continue;
      }
      total++;
      var get = (function (r) { return function (f) { return cols[f] === undefined ? '' : r[cols[f]]; }; })(row);
      var r = importRow_(get, now, receivedDate);
      if (r.idOk) validIds++;
      var listName = String(get('Name') || '').trim() + ' ' + String(get('Surname') || '').trim();
      var ref = '';
      var to = r.record ? r.record.NearestFacility : '';
      var toInsts = r.record && to ? instNames(to, r.record.District) : [];
      var ex = r.status === 'Ready' ? existing[r.id] : null;
      if (r.status === 'Ready' && seen[r.id]) {
        r.status = 'Duplicate';
        r.notes.unshift('Same ID number as row ' + seen[r.id] + ' of this list');
        report.duplicates.push([i + 1, listName, r.id, 'Same ID number as row ' + seen[r.id]]);
      } else if (ex) {
        seen[r.id] = i + 1;
        ref = ex.ref;
        var from = String(facCol[ex.index][0] || '').trim();
        if (!to) {
          r.status = 'Duplicate';
          r.notes.unshift('Already in Applications as ' + ex.ref + '; the list has no institution, so nothing was changed');
          report.same.push([i + 1, ex.ref, ex.name, r.id, from || '(blank)', 'No institution in the list']);
        } else if (from && facilityKey_(from) === facilityKey_(to)) {
          r.status = 'Duplicate';
          r.notes.unshift('Already in Applications as ' + ex.ref + ' with this institution; nothing to change');
          report.same.push([i + 1, ex.ref, ex.name, r.id, from, 'Already correct']);
        } else if (!toInsts.length) {
          r.status = 'Rejected';
          r.notes.unshift('Already in Applications as ' + ex.ref + '. The institution "' + to +
            '" has no posts on the allocation list, so the institution was not changed');
          report.rejected.push([i + 1, listName, r.id, 'Institution "' + to + '" has no posts on the allocation list (' +
            ex.ref + ' left as ' + (from || 'blank') + ')']);
        } else {
          r.status = 'Change institution';
          var notes = ['Already in Applications as ' + ex.ref + ' (' + ex.channel.toLowerCase() + '): institution ' +
            (from ? 'changes from ' + from : 'was blank') + ', now ' + to];
          var st = sel[ex.ref];
          if (st && SEL_ACTIVE[st.status] && toInsts.indexOf(st.institutionName) === -1) {
            notes.push('Has the status ' + st.status + ' at ' + st.institutionName + '; that status stays: review it there');
          }
          if (ex.channel === 'Online') notes.push('Online application: the applicant chose ' + (from || 'no institution'));
          r.notes = notes.concat(r.notes);
          if (commit) {
            facCol[ex.index][0] = safeCell_(to);
            facChanged = true;
            r.status = 'Institution changed';
            log.push([now, 'import-institutions', SHEET_NAME, ex.ref, 'NearestFacility', from, to,
              'Institution from the corrected import list (Import tab row ' + (i + 1) + ')']);
          }
          report.changes.push({ row: i + 1, ref: ex.ref, name: ex.name, id: r.id, channel: ex.channel, from: from,
            to: to, fromInsts: from ? instNames(from, appDistricts[ex.index][0]) : [], toInsts: toInsts,
            groups: importGroups_(r.record, now), note: notes.slice(1).join('; ') });
        }
      } else if (r.status === 'Ready') {
        seen[r.id] = i + 1;
        if (!toInsts.length) {
          r.notes.push('Institution ' + (to ? '"' + to + '" has no posts on the allocation list' : 'missing') +
            ': this applicant will not appear at any institution');
          report.noInstitution.push([i + 1, listName, r.id, to || '(blank)']);
        }
        if (commit) {
          counter++;
          ref = makeReference_(now, counter);
          var values = { Timestamp: now, Reference: ref };
          FIELDS.forEach(function (f) { values[f] = safeCell_(r.record[f]); });
          values.Consent = 'Paper application (imported list)';
          values['Channel'] = 'Captured';
          values['Captured By'] = safeCell_(who);
          values['Captured By District'] = displayDistrict_(r.record.District);
          values['Date Received'] = r.received;
          values['Received At'] = safeCell_(r.receivedAt);
          values['Paper Documents'] = r.paper;
          toAdd.push(HEADERS.map(function (h) { return values[h] === undefined ? '' : values[h]; }));
          r.status = 'Imported';
        }
        report.added.push({ row: i + 1, ref: ref, name: listName, id: r.id, to: to, toInsts: toInsts,
          groups: importGroups_(r.record, now) });
      } else {
        report.rejected.push([i + 1, listName, r.id || String(get('SouthAfricanID') || ''), r.notes[0] || 'Rejected']);
      }
      counts[r.status]++;
      results.push([r.status, ref, r.id || '', r.cell || '', r.record ? displayDistrict_(r.record.District) : '',
        r.record ? r.record.LocalMunicipality : '', to, r.notes.join('; ')]);
    }

    if (commit && facChanged) {
      apps.getRange(2, C('NearestFacility'), appLast - 1, 1).setNumberFormat('@').setValues(facCol);
    }
    if (toAdd.length) {
      // Keep ID numbers, cellphone numbers and ward numbers as text.
      apps.getRange(appLast + 1, 2, toAdd.length, HEADERS.length - 1).setNumberFormat('@');
      apps.getRange(appLast + 1, 1, toAdd.length, HEADERS.length).setValues(toAdd);
      props.setProperty('counter', String(counter));
    }
    if (log.length) {
      var cs = headedSheet_(CORRECTIONS_SHEET, CORRECTIONS_HEADERS);
      var cStart = cs.getLastRow() + 1;
      cs.getRange(cStart, 1, log.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
      cs.getRange(cStart, 1, log.length, CORRECTIONS_HEADERS.length).setValues(log);
    }
    if (toAdd.length || facChanged) bumpApps_();

    sheet.getRange(1, resultCol + 1, 1, IMPORT_RESULTS.length).setValues([IMPORT_RESULTS])
      .setFontWeight('bold').setBackground('#0a6b3d').setFontColor('#ffffff');
    var body = sheet.getRange(2, resultCol + 1, results.length, IMPORT_RESULTS.length);
    body.setNumberFormat('@').setValues(results);
    body.setBackgrounds(results.map(function (res) {
      var colour = IMPORT_COLOURS[res[0]] || null;
      return res.map(function () { return colour; });
    }));

    var out = { counts: counts, total: total, validIds: validIds, imported: toAdd.length, changed: log.length,
      hasDateColumn: cols.DateReceived !== undefined };
    writeImportReport_(out, report, allocs, commit, now);
    SpreadsheetApp.flush();
    return out;
  } finally {
    if (lock) lock.releaseLock();
  }
}

/** Youth, woman, person with a disability, from an imported record. */
function importGroups_(rec, now) {
  if (!rec) return { youth: false, women: false, pwd: false };
  var age = rec.DateOfBirth ? ageOn_(rec.DateOfBirth, now) : null;
  return { youth: age !== null && age <= YOUTH_MAX_AGE, women: rec.Gender === 'Female', pwd: rec.DisabilityStatus === 'Yes' };
}

var IMPORT_REPORT_SHEET = 'Import Report';

/**
 * The Import Report tab, for verification: the totals, the effect per
 * institution (applications gained, lost and new, with youth, women and
 * persons with disabilities among those coming in), and every row changed,
 * added, rejected or left as a duplicate. Rewritten on every check and import.
 */
function writeImportReport_(out, rep, allocs, commit, now) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(IMPORT_REPORT_SHEET) || ss.insertSheet(IMPORT_REPORT_SHEET);
  sh.clear();
  var green = '#0a6b3d', pale = '#eef6f0', grey = '#5d6b62';
  var row = 1;
  var put = function (values, style) {
    var width = values[0].length;
    var rg = sh.getRange(row, 1, values.length, width);
    rg.setNumberFormat('@').setValues(values.map(function (r) { return r.map(function (v) { return v === null || v === undefined ? '' : String(v); }); }));
    if (style) style(rg);
    row += values.length;
    return rg;
  };
  var title = function (text, note) {
    sh.getRange(row, 1).setValue(text).setFontSize(13).setFontWeight('bold').setFontColor(green);
    row++;
    if (note) { sh.getRange(row, 1).setValue(note).setFontColor(grey).setFontStyle('italic'); row++; }
  };
  var table = function (headers, rows, empty) {
    put([headers], function (rg) { rg.setFontWeight('bold').setBackground(green).setFontColor('#ffffff').setWrap(true); });
    if (!rows.length) {
      sh.getRange(row, 1).setValue(empty || 'None.').setFontColor(grey);
      row++;
    } else {
      var top = row;
      put(rows);
      for (var k = 1; k < rows.length; k += 2) sh.getRange(top + k, 1, 1, headers.length).setBackground(pale);
    }
    row++;
  };
  var c = out.counts;
  var changes = rep.changes, added = rep.added;
  var fromBlank = changes.filter(function (x) { return !x.from; }).length;

  sh.getRange(row, 1).setValue('EPWP import report').setFontSize(18).setFontWeight('bold').setFontColor(green);
  row++;
  sh.getRange(row, 1).setValue((commit ? 'Import done ' : 'Check only (nothing changed yet) ') +
    Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm') + ' by ' + adminName_() +
    '. Rows from the Import tab. Every institution change is also in the Corrections tab.').setFontColor(grey);
  row += 2;

  title('1. Summary');
  table(['What', 'Rows', 'Explanation'], [
    ['Rows in the list', out.total, 'Rows with anything in them'],
    ['Valid ID numbers', out.validIds, 'Valid South African ID number (13 digits, check digit and date of birth; a lost leading 0 ' +
      'put back only when the age agrees) and age 18 to 45, as before. Rows done by an earlier run are not checked again'],
    ['Rejected', c.Rejected, 'See section 5 for the reason of each'],
    ['Repeated in the list', rep.duplicates.length, 'The same ID number earlier in the list: left out'],
    ['Already in the system, institution correct', rep.same.length, 'Nothing changed'],
    [commit ? 'Institution changed' : 'Institution to change', changes.length,
      fromBlank + ' had no institution, ' + (changes.length - fromBlank) + ' had another one. Nothing else of theirs changed'],
    ['  of whom have a status at the old institution', changes.filter(function (x) { return /^Has the status/.test(x.note); }).length,
      'Shortlisted, selected or on reserve there before the change. That status stays: review it at that institution (see section 3)'],
    [commit ? 'New applications imported' : 'New applications to import', added.length,
      rep.noInstitution.length + ' of them without an institution that has posts'],
    ['Imported or changed by an earlier run', c.Imported + c['Institution changed'] - (commit ? added.length + changes.length : 0),
      'Rows already marked Imported or Institution changed']
  ]);

  // Per institution: what this import does to the numbers on the Selection screen.
  var per = {};
  var inst = function (name) {
    var a = allocs.filter(function (x) { return x.name === name; })[0];
    return per[name] || (per[name] = { district: a ? displayDistrict_(a.district) : '', name: name, posts: a ? a.posts : '',
      gained: 0, lost: 0, added: 0, youth: 0, women: 0, pwd: 0 });
  };
  var incoming = function (p, g) { if (g.youth) p.youth++; if (g.women) p.women++; if (g.pwd) p.pwd++; };
  changes.forEach(function (x) {
    x.toInsts.forEach(function (n) { if (x.fromInsts.indexOf(n) === -1) { var p = inst(n); p.gained++; incoming(p, x.groups); } });
    x.fromInsts.forEach(function (n) { if (x.toInsts.indexOf(n) === -1) inst(n).lost++; });
  });
  added.forEach(function (x) { x.toInsts.forEach(function (n) { var p = inst(n); p.added++; incoming(p, x.groups); }); });
  var perRows = Object.keys(per).map(function (k) { return per[k]; })
    .sort(function (a, b) { return a.district < b.district ? -1 : a.district > b.district ? 1 : a.name < b.name ? -1 : 1; })
    .map(function (p) {
      var inN = p.gained + p.added;
      var pc = function (n) { return inN ? n + ' (' + Math.round(n / inN * 100) + '%)' : '0'; };
      return [p.district, p.name, p.posts, p.gained, p.lost, p.added, p.gained + p.added - p.lost, pc(p.youth), pc(p.women), pc(p.pwd)];
    });
  title('2. Per institution', 'Applicants each institution gains (institution changed to it), loses (changed away) and gets as new ' +
    'applications. Youth, women and PwD: among those coming in. The Selection screen and its targets use the new numbers at once.');
  table(['District', 'Institution', 'Posts', 'Gained', 'Lost', 'New', 'Net change', 'Youth (18-35)', 'Women', 'PwD'], perRows);

  title('3. Institution ' + (commit ? 'changed' : 'to change'), 'Matched by ID number. Only the institution (nearest facility) changes.');
  table(['Import row', 'Reference', 'Applicant', 'ID number', 'How applied', 'Institution before', 'Institution now', 'Note'],
    changes.map(function (x) { return [x.row, x.ref, x.name, x.id, x.channel, x.from || '(blank)', x.to, x.note]; }));

  title('4. New applications ' + (commit ? 'imported' : 'to import'));
  table(['Import row', 'Reference', 'Applicant', 'ID number', 'Institution', 'Counted at'],
    added.map(function (x) { return [x.row, x.ref || '(given on import)', x.name, x.id, x.to || '(blank)',
      x.toInsts.join(', ') || 'No institution with posts']; }));

  title('5. Rejected', 'Fix these rows in the list and run the check again.');
  table(['Import row', 'Applicant', 'ID number in the list', 'Reason'], rep.rejected);

  title('6. Left out: repeated in the list, or already correct');
  table(['Import row', 'Applicant', 'ID number', 'Why'], rep.duplicates.concat(rep.same.map(function (x) {
    return [x[0], x[2] + ' (' + x[1] + ')', x[3], x[5] + (x[4] && x[4] !== '(blank)' ? ': ' + x[4] : '')];
  })));

  sh.setColumnWidth(1, 210);
  sh.setColumnWidths(2, 7, 150);
  sh.setColumnWidth(8, 360);
}

/** Cleans and checks one row of the Import tab. */
function importRow_(get, now, receivedDate) {
  var notes = [];
  var out = { status: 'Ready', notes: notes };
  var reject = function (why) { out.status = 'Rejected'; notes.unshift(why); out.record = null; return out; };
  var text = function (v, max) {
    if (v instanceof Date) v = Utilities.formatDate(v, TIME_ZONE, 'yyyy-MM-dd');
    return String(v === undefined || v === null ? '' : v).replace(/[\s ]+/g, ' ').trim().slice(0, max || 200);
  };

  var name = text(get('Name')), surname = text(get('Surname'));
  if (!name && !surname) return reject('No name or surname');

  // ID number. Excel stores it as a number, which drops the leading 0 of
  // people born from 2000 to 2009.
  var rawId = get('SouthAfricanID');
  if (typeof rawId === 'string' && /\d[.,]?\d*E\+\d+/i.test(rawId)) {
    return reject('ID number was cut short by Excel (' + rawId.trim() + '). Type the full ID number in again');
  }
  var digits = (typeof rawId === 'number' ? rawId.toFixed(0) : String(rawId)).replace(/\D/g, '');
  out.id = digits;
  var listedAge = parseInt(String(get('Age')).replace(/[^\d]/g, ''), 10);
  var dob;
  if (!digits) return reject('No ID number');
  if (digits.length === 13) {
    dob = idBirthDate_(digits);
    if (!dob) return reject('ID number ' + digits + ' is not a valid South African ID number');
  } else if (digits.length === 11 || digits.length === 12) {
    var padded = ('00' + digits).slice(-13);
    dob = idBirthDate_(padded);
    if (!dob) return reject('ID number ' + digits + ' has ' + digits.length + ' digits and is not valid even with a 0 in front');
    var paddedAge = ageOn_(dob, now);
    if (!isNaN(listedAge) && Math.abs(paddedAge - listedAge) > 1) {
      return reject('ID number ' + digits + ' has ' + digits.length + ' digits. With a 0 in front the person would be born ' +
        dob + ' (age ' + paddedAge + '), which does not match the age ' + listedAge + ' in the list');
    }
    notes.push('0 added to the front of the ID number (born ' + dob.slice(0, 4) +
      (isNaN(listedAge) ? '; there is no age in the list to confirm it' : ', agrees with age ' + listedAge) + ')');
    digits = padded;
  } else {
    return reject('ID number ' + digits + ' has ' + digits.length + ' digits instead of 13');
  }
  out.id = digits;
  var age = ageOn_(dob, now);
  if (age < MIN_AGE || age > MAX_AGE) return reject('Age ' + age + ' (from the ID number) is outside ' + MIN_AGE + ' to ' + MAX_AGE);
  out.idOk = true;   // a valid ID number of someone in the age range
  if (!isNaN(listedAge) && Math.abs(age - listedAge) > 1) notes.push('Age in the list is ' + listedAge + ' but the ID number gives ' + age);

  // Gender: F/M as Female/Male, checked against the ID number.
  var idGender = Number(digits.substr(6, 4)) >= 5000 ? 'Male' : 'Female';
  var g = text(get('Gender')).toLowerCase();
  var gender = /^(f|female|fem)$/.test(g) ? 'Female' : /^(m|male)$/.test(g) ? 'Male' : /prefer/.test(g) ? 'Prefer not to say' : '';
  if (!gender) {
    gender = idGender;
    notes.push((g ? 'Gender "' + g + '" not recognised' : 'No gender in the list') + '; ' + idGender + ' taken from the ID number');
  } else if (gender !== 'Prefer not to say' && gender !== idGender) {
    notes.push('Gender in the list is ' + gender + ' but the ID number is for a ' + idGender.toLowerCase());
  }

  // Cellphone numbers: Excel drops the leading 0 as well.
  var cell = importPhone_(get('CellphoneNumber'));
  if (!cell.number) notes.push('No cellphone number');
  else if (!cell.ok) notes.push('Cellphone number ' + cell.number + ' does not have 10 digits; kept as captured');
  else if (cell.fixed) notes.push('0 added to the front of the cellphone number');
  out.cell = cell.number;
  var alt = importPhone_(get('AlternativeNumber'));
  if (alt.number && !alt.ok) notes.push('Alternative number ' + alt.number + ' does not have 10 digits; kept as captured');

  var place = importPlace_(get('District'), get('LocalMunicipality'), get('NearestFacility'));
  if (!place.district) return reject('District not recognised. Add a District column (for example "Chris Hani")');
  if (!place.local) {
    return reject('Local municipality could not be worked out. Add a Local Municipality column, ' +
      'or an Institution that is on the facility list');
  }
  notes.push.apply(notes, place.notes);

  var disability = text(get('DisabilityStatus')).toLowerCase();
  disability = /^(y|yes|ja)$/.test(disability) ? 'Yes' : /^(n|no|none|nee)$/.test(disability) ? 'No' : text(get('DisabilityStatus'));

  var ward = text(get('MunicipalWardNo')).replace(/^ward\s*/i, '');

  out.record = {
    Title: text(get('Title'), 20),
    Name: name,
    Surname: surname,
    SouthAfricanID: digits,
    DateOfBirth: dob,
    Gender: gender,
    DisabilityStatus: disability,
    CurrentAddress: text(get('CurrentAddress'), 300),
    CellphoneNumber: cell.number,
    AlternativeNumber: alt.number,
    EmailAddress: text(get('EmailAddress')),
    District: place.district,
    LocalMunicipality: place.local,
    NearestFacility: place.facility,
    MunicipalWardNo: ward,
    HighestSchoolLevel: tidyQualification_(text(get('HighestSchoolLevel'))),
    PracticalSkills: text(get('PracticalSkills')),
    OtherSkills: text(get('OtherSkills'))
  };

  var day = get('DateReceived');
  out.received = day instanceof Date ? Utilities.formatDate(day, TIME_ZONE, 'yyyy-MM-dd') : importDate_(text(day));
  if (!out.received) {
    if (text(day)) notes.push('Date received "' + text(day) + '" not understood; used ' + (receivedDate || 'the import date'));
    out.received = receivedDate || Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd');
  }
  out.receivedAt = place.facility || text(get('NearestFacility')) || 'Imported list';
  var yes = function (f) { return /^(y|yes)$/i.test(text(get(f))); };
  var paper = [];
  if (yes('IDAttached')) paper.push('ID copy');
  if (yes('QualificationAttached')) paper.push('Results copy');
  out.paper = paper.length ? paper.join(', ') : 'Not recorded in the list';
  return out;
}

/** A phone number with a lost leading 0 put back. */
function importPhone_(v) {
  var d = (typeof v === 'number' ? v.toFixed(0) : String(v === undefined || v === null ? '' : v)).replace(/\D/g, '');
  var fixed = false;
  if (/^27\d{9}$/.test(d)) d = '0' + d.slice(2);
  else if (/^[1-9]\d{8}$/.test(d)) { d = '0' + d; fixed = true; }
  return { number: d, ok: /^0\d{9}$/.test(d), fixed: fixed };
}

/** "2026-11-14", "14/11/2026" or "14-11-2026" as yyyy-mm-dd, else ''. */
function importDate_(s) {
  s = String(s || '').trim();
  var m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(s);
  var y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else {
    m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/.exec(s);
    if (!m) return '';
    y = +m[3]; mo = +m[2]; d = +m[1];
  }
  var date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return '';
  var iso = y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
  return iso > Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd') ? '' : iso;
}

/** "GRADE 12" as "Grade 12", "NCV-LEVEL4 MANAGEMENT" as "NC(V) Level 4 Management", and so on. */
function tidyQualification_(q) {
  q = String(q || '').replace(/[`´"]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[\s:;,.-]+$/, '');
  if (!q) return '';
  var small = { 'in': 1, 'of': 1, 'and': 1, 'for': 1, 'the': 1, 'a': 1 };
  q = q.toLowerCase().split(' ').map(function (w, i) {
    if (i > 0 && small[w]) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
  return q
    .replace(/\bNc\s*\(?v\)?(?=[\s\-:]|level|$)\s*-?\s*/i, 'NC(V) ')
    .replace(/\bAbet\b/g, 'ABET')
    .replace(/\bN(\d)\b/g, 'N$1')
    .replace(/\bLevel\s*(\d+)/gi, 'Level $1')
    .replace(/\bGr\.?\s*(\d+)\b/g, 'Grade $1')
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s+/g, ' ').trim();
}

/** Lower-case letters only, without "district", "municipality" and similar words. */
function placeKey_(s) {
  return String(s || '').toLowerCase()
    .replace(/\b(local|district|metropolitan|metro|municipality|municipal|mm|dm|lm)\b/g, '')
    .replace(/[^a-z]/g, '');
}

var FACILITY_KEYS_ = {};
function facilityKey_(s) {
  var k = String(s || '');
  if (Object.prototype.hasOwnProperty.call(FACILITY_KEYS_, k)) return FACILITY_KEYS_[k];
  return (FACILITY_KEYS_[k] = facilityKeyOf_(k));
}

function facilityKeyOf_(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ')
    .replace(/\bcommunity health cent(er|re)\b/g, 'chc')
    .replace(/\b(hospitals?|hosp)\b\.?/g, 'hosp')
    .replace(/[^a-z0-9]/g, '');
}

var DISTRICT_EXTRA_NAMES = { nmb: 'N Mandela Bay MM', nelsonmandelabay: 'N Mandela Bay MM', bcm: 'Buffalo City Metro', ortambo: 'OR Tambo District' };

function districtFromText_(s) {
  var key = placeKey_(s);
  if (!key) return '';
  if (DISTRICT_EXTRA_NAMES[key]) return DISTRICT_EXTRA_NAMES[key];
  for (var i = 0; i < DISTRICTS.length; i++) {
    if (placeKey_(DISTRICTS[i][0]) === key || placeKey_(DISTRICTS[i][1]) === key) return DISTRICTS[i][0];
  }
  return '';
}

/**
 * District, local municipality and facility for an imported row. The
 * "municipality" column sometimes holds the district (for example
 * "CHRIS HANI"), so both columns are tried for the district.
 */
function importPlace_(districtText, localText, facilityText) {
  var notes = [];
  var district = districtFromText_(districtText) || districtFromText_(localText);
  var local = '', facility = '';
  var districts = district ? [district] : Object.keys(UNITS);

  var lk = placeKey_(localText);
  if (lk) {
    districts.some(function (d) {
      return Object.keys(UNITS[d] || {}).some(function (l) {
        if (placeKey_(l) === lk) { local = l; district = district || d; return true; }
        return false;
      });
    });
  }

  if (lk && !local && !districtFromText_(localText)) {
    notes.push('Municipality "' + String(localText).trim() + '" not recognised');
  }

  // The institution is where the person applied. It may be in another local
  // municipality of the same district than where the person lives.
  var fk = facilityKey_(facilityText);
  var fromFacility = false;
  if (fk) {
    (district ? [district] : districts).some(function (d) {
      return Object.keys(UNITS[d] || {}).some(function (l) {
        return (UNITS[d][l] || []).some(function (f) {
          if (facilityKey_(f) !== fk) return false;
          facility = f;
          if (!local) { local = l; fromFacility = true; }
          district = district || d;
          return true;
        });
      });
    });
    if (!facility) {
      notes.push('Institution "' + String(facilityText).replace(/\s+/g, ' ').trim() + '" is not on the facility list; kept as captured');
      facility = String(facilityText).replace(/\s+/g, ' ').trim();
    }
  }
  if (fromFacility) notes.push('Local municipality taken from the institution');
  return { district: district, local: local, facility: facility, notes: notes };
}

/* =====================================================================
 * Selector dashboard (in the Sheet only, not on the website)
 *
 * For the supervisor of the selection teams: what each user with selection
 * access has done, from the Selection History (every status change, document
 * check and target reason, with who and when), the Selections tab (the
 * current decisions) and the Document Checks tab. Written as a snapshot to
 * the "Selector Dashboard" tab: EPWP > Selector dashboard > Refresh now, or
 * every hour automatically. Only counts and the selectors' names are shown,
 * never applicants' details.
 * ===================================================================== */

var DASH_SHEET = 'Selector Dashboard';
var DASH_DAYS = 14;                       // days in the daily activity grid
var DASH_COLOURS = { green: '#0a6b3d', dark: '#06402b', pale: '#eef6f0', yellow: '#ffd21f', grey: '#5d6b62' };

/** Menu: rebuild the Selector Dashboard tab now. */
function refreshSelectorDashboard() {
  var out = buildSelectorDashboard_();
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast('Selector Dashboard refreshed: ' + out.users + ' selectors, ' +
      out.actions + ' actions.', 'EPWP', 5);
  } catch (err) { /* no toast when run by the hourly trigger */ }
}

/** Menu: refresh the dashboard every hour (one trigger, made once). */
function startDashboardRefresh() {
  stopDashboardRefresh_();
  ScriptApp.newTrigger('refreshSelectorDashboard').timeBased().everyHours(1).create();
  refreshSelectorDashboard();
  SpreadsheetApp.getUi().alert('Selector dashboard', 'The Selector Dashboard tab will now refresh every hour. ' +
    'Use "Stop the hourly refresh" to switch it off.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function stopDashboardRefresh() {
  var n = stopDashboardRefresh_();
  SpreadsheetApp.getUi().alert('Selector dashboard', n ? 'The hourly refresh is switched off.' : 'There was no hourly refresh.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function stopDashboardRefresh_() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'refreshSelectorDashboard') { ScriptApp.deleteTrigger(t); n++; }
  });
  return n;
}

/** The figures per selector, from the selection tabs. */
function selectorFigures_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var read = function (name, width) {
    var sh = ss.getSheetByName(name);
    var n = sh ? sh.getLastRow() - 1 : 0;
    return n > 0 ? sh.getRange(2, 1, n, width).getValues() : [];
  };
  var now = new Date();
  var dayOf = function (d) { return Utilities.formatDate(d, TIME_ZONE, 'yyyy-MM-dd'); };
  var today = dayOf(now);
  var days = [];
  for (var i = DASH_DAYS - 1; i >= 0; i--) days.push(dayOf(new Date(now.getTime() - i * 86400000)));
  var weekAgo = now.getTime() - 7 * 86400000;

  // Who: "Name (username)" in the logs.
  var users = {};
  var userOf = function (by) {
    by = String(by || '').trim();
    if (!by || by === 'System correction') return null;
    var m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(by);
    var key = (m ? m[2] : by).toLowerCase();
    return users[key] || (users[key] = {
      key: key, name: m ? m[1] : by, district: '',
      actions: 0, statusChanges: 0, to: {}, cleared: 0, changedDecision: 0, docChecks: 0, reasons: 0, contracts: 0,
      refs: {}, insts: {}, days: {}, first: null, last: null, week: 0, hours: {},
      now: { Shortlisted: 0, Selected: 0, Reserve: 0, 'Not suitable': 0, Withdrawn: 0 }, verifiedNow: 0
    });
  };
  var insts = {};
  var instOf = function (name, district) {
    var k = String(name || '').trim();
    if (!k) return null;
    var it = insts[k] || (insts[k] = { name: k, district: '', now: { Shortlisted: 0, Selected: 0, Reserve: 0, 'Not suitable': 0, Withdrawn: 0 },
      selectors: {}, actions: 0, last: null });
    if (district && !it.district) it.district = displayDistrict_(districtCode_(district) || district);
    return it;
  };

  var history = read(SEL_LOG_SHEET, SEL_LOG_HEADERS.length);
  history.forEach(function (h) {
    var u = userOf(h[7]);
    if (!u) return;
    var when = h[0] instanceof Date ? h[0] : new Date(h[0]);
    if (isNaN(when.getTime())) return;
    var from = String(h[4] || ''), to = String(h[5] || ''), ref = String(h[1] || '').trim();
    var instName = String(h[3] || '').split(' > ').pop();
    u.actions++;
    if (/^Documents:/.test(from) || /^Documents:/.test(to)) {
      u.docChecks++;
    } else if (/^Contract:/.test(from) || /^Contract:/.test(to)) {
      u.contracts++;
    } else if (/^Target reason/.test(from) || /^Target reason/.test(to)) {
      u.reasons++;
    } else {
      u.statusChanges++;
      if (to === 'Not reviewed') u.cleared++; else u.to[to] = (u.to[to] || 0) + 1;
      if (from && from !== 'Not reviewed') u.changedDecision++;
    }
    if (ref) u.refs[ref] = 1;
    var it = instOf(instName);
    if (it) {
      u.insts[it.name] = 1;
      it.selectors[u.name] = 1;
      it.actions++;
      if (!it.last || when > it.last) it.last = when;
    }
    var d = dayOf(when);
    u.days[d] = (u.days[d] || 0) + 1;
    var hr = Number(Utilities.formatDate(when, TIME_ZONE, 'H'));
    u.hours[hr] = (u.hours[hr] || 0) + 1;
    if (!u.first || when < u.first) u.first = when;
    if (!u.last || when > u.last) u.last = when;
    if (when.getTime() >= weekAgo) u.week++;
  });

  // Current decisions, by who made them.
  read(SEL_SHEET, SEL_HEADERS.length).forEach(function (r) {
    var status = String(r[5] || '').trim();
    var it = instOf(r[4], r[3]);
    if (it && it.now[status] !== undefined) it.now[status]++;
    var u = userOf(r[7]);
    if (u && u.now[status] !== undefined) u.now[status]++;
  });
  read(DOC_SHEET, DOC_HEADERS.length).forEach(function (r) {
    var u = userOf(r[7]);
    if (u && r[4] === 'Verified' && r[5] === 'Verified') u.verifiedNow++;
  });

  // The district each selector works for, from the Users tab.
  var usersTab = ss.getSheetByName(USERS_SHEET);
  if (usersTab && usersTab.getLastRow() > 1) {
    usersTab.getRange(2, 1, usersTab.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) {
      var u = users[String(r[0]).trim().toLowerCase()];
      if (u) u.district = r[2];
    });
  }

  var list = Object.keys(users).map(function (k) { return users[k]; })
    .sort(function (a, b) { return b.actions - a.actions || (a.name < b.name ? -1 : 1); });
  var instList = Object.keys(insts).map(function (k) { return insts[k]; })
    .filter(function (it) { return it.actions || it.now.Shortlisted || it.now.Selected || it.now.Reserve; })
    .sort(function (a, b) { return (a.district < b.district ? -1 : a.district > b.district ? 1 : 0) || (a.name < b.name ? -1 : 1); });
  return { users: list, insts: instList, days: days, today: today, now: now };
}

/** Writes the Selector Dashboard tab: summary, a table per selector, daily activity, institutions and charts. */
function buildSelectorDashboard_() {
  var f = selectorFigures_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(DASH_SHEET) || ss.insertSheet(DASH_SHEET);
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  sh.clear();
  sh.clearConditionalFormatRules();
  sh.setHiddenGridlines(true);
  var C = DASH_COLOURS;
  var fmtWhen = function (d) { return d ? Utilities.formatDate(d, TIME_ZONE, 'yyyy-MM-dd HH:mm') : ''; };
  var sum = function (k) { return f.users.reduce(function (t, u) { return t + (typeof k === 'function' ? k(u) : u[k]); }, 0); };
  var allActions = sum('actions');
  var engaged = {};
  f.users.forEach(function (u) { Object.keys(u.refs).forEach(function (r) { engaged[r] = 1; }); });
  var activeToday = f.users.filter(function (u) { return u.days[f.today]; }).length;

  var row = 1;
  var title = function (text, note) {
    sh.getRange(row, 1).setValue(text).setFontSize(13).setFontWeight('bold').setFontColor(C.dark);
    if (note) sh.getRange(row + 1, 1).setValue(note).setFontColor(C.grey).setFontStyle('italic');
    row += note ? 2 : 1;
  };
  var table = function (headers, rows, numericFrom) {
    var top = row;
    sh.getRange(row, 1, 1, headers.length).setNumberFormat('@').setValues([headers]).setFontWeight('bold').setBackground(C.green)
      .setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
    row++;
    if (rows.length) {
      sh.getRange(row, 1, rows.length, headers.length).setValues(rows);
      for (var i = 1; i < rows.length; i += 2) sh.getRange(row + i, 1, 1, headers.length).setBackground(C.pale);
      if (numericFrom !== undefined) sh.getRange(row, numericFrom + 1, rows.length, headers.length - numericFrom).setHorizontalAlignment('right');
      row += rows.length;
    } else {
      sh.getRange(row, 1).setValue('Nothing recorded yet.').setFontColor(C.grey);
      row++;
    }
    row++;
    return { top: top, rows: rows.length, cols: headers.length };
  };

  // 1. Heading and summary cards
  sh.getRange(row, 1).setValue('EPWP selection: productivity per selector').setFontSize(18).setFontWeight('bold').setFontColor(C.dark);
  row++;
  sh.getRange(row, 1).setValue('Refreshed ' + fmtWhen(f.now) + '. From the Selection History, Selections and Document Checks tabs. ' +
    'Refresh with EPWP > Selector dashboard. Do not type in this tab: it is rebuilt each time.').setFontColor(C.grey);
  row += 2;
  var cards = [
    ['Selectors active', f.users.length, activeToday + ' active today'],
    ['Applicants engaged', Object.keys(engaged).length, 'Given a status or checked'],
    ['Actions', allActions, sum('week') + ' in the last 7 days'],
    ['Status changes', sum('statusChanges'), sum('changedDecision') + ' changed an earlier decision'],
    ['Documents checked', sum('docChecks'), sum('verifiedNow') + ' applicants fully verified'],
    ['Selected now', sum(function (u) { return u.now.Selected; }), sum(function (u) { return u.now.Shortlisted; }) + ' shortlisted, ' +
      sum(function (u) { return u.now.Reserve; }) + ' on reserve']
  ];
  cards.forEach(function (c, i) {
    var col = 1 + i * 3;
    sh.getRange(row, col, 1, 3).merge().setValue(c[0]).setFontWeight('bold').setFontColor(C.grey).setBackground(C.pale);
    sh.getRange(row + 1, col, 1, 3).merge().setValue(c[1]).setFontSize(22).setFontWeight('bold').setFontColor(C.dark)
      .setBackground(C.pale).setHorizontalAlignment('left');
    sh.getRange(row + 2, col, 1, 3).merge().setValue(c[2]).setFontColor(C.grey).setBackground(C.pale).setFontSize(9);
    sh.getRange(row, col, 3, 1).setBorder(null, true, null, null, null, null, C.green, SpreadsheetApp.BorderStyle.SOLID_THICK);
  });
  row += 4;

  // 2. Per selector
  title('1. Each selector', 'Actions: every status change, document check and target reason. "Now" columns: decisions that are ' +
    'currently theirs (the last person to set the status). Changed decisions: a status set over an earlier one.');
  var busiest = function (u) {
    var best = -1, at = '';
    Object.keys(u.hours).forEach(function (h) { if (u.hours[h] > best) { best = u.hours[h]; at = ('0' + h).slice(-2) + 'h00'; } });
    return at;
  };
  var userRows = f.users.map(function (u) {
    var active = Object.keys(u.days).length;
    return [u.name, u.key, u.district, u.actions, allActions ? Math.round(u.actions / allActions * 1000) / 10 : 0,
      Object.keys(u.refs).length, u.statusChanges, u.to.Shortlisted || 0, u.to.Selected || 0, u.to.Reserve || 0,
      u.to['Not suitable'] || 0, u.to.Withdrawn || 0, u.cleared, u.changedDecision, u.docChecks, u.reasons,
      u.now.Shortlisted, u.now.Selected, u.now.Reserve, u.verifiedNow, Object.keys(u.insts).length,
      active, active ? Math.round(u.actions / active * 10) / 10 : 0, u.week, u.days[f.today] || 0, busiest(u),
      u.first || '', u.last || ''];
  });
  var userHeaders = ['Selector', 'Username', 'Access', 'Actions', '% of all actions', 'Applicants engaged', 'Status changes',
    'Set to Shortlisted', 'Set to Selected', 'Set to Reserve', 'Set to Not suitable', 'Set to Withdrawn', 'Cleared',
    'Changed decisions', 'Document checks', 'Target reasons', 'Shortlisted now', 'Selected now', 'Reserve now',
    'Fully verified now', 'Institutions', 'Active days', 'Actions per active day', 'Last 7 days', 'Today', 'Busiest hour',
    'First action', 'Last action'];
  if (userRows.length) {
    userRows.push(['Team total', '', '', allActions, 100, Object.keys(engaged).length, sum('statusChanges'),
      sum(function (u) { return u.to.Shortlisted || 0; }), sum(function (u) { return u.to.Selected || 0; }),
      sum(function (u) { return u.to.Reserve || 0; }), sum(function (u) { return u.to['Not suitable'] || 0; }),
      sum(function (u) { return u.to.Withdrawn || 0; }), sum('cleared'), sum('changedDecision'), sum('docChecks'), sum('reasons'),
      sum(function (u) { return u.now.Shortlisted; }), sum(function (u) { return u.now.Selected; }),
      sum(function (u) { return u.now.Reserve; }), sum('verifiedNow'), f.insts.length, '', '', sum('week'),
      sum(function (u) { return u.days[f.today] || 0; }), '', '', '']);
  }
  var ut = table(userHeaders, userRows, 3);
  if (userRows.length) {
    sh.getRange(ut.top + ut.rows, 1, 1, ut.cols).setFontWeight('bold').setBorder(true, null, null, null, null, null, C.dark,
      SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    var data = function (col) { return sh.getRange(ut.top + 1, col, Math.max(1, ut.rows - 1), 1); };
    // Data bars as colour scales: the busiest selectors stand out.
    [4, 6, 15, 23].forEach(function (col) {
      sh.setConditionalFormatRules(sh.getConditionalFormatRules().concat([SpreadsheetApp.newConditionalFormatRule()
        .setGradientMinpointWithValue('#ffffff', SpreadsheetApp.InterpolationType.NUMBER, '0')
        .setGradientMaxpoint('#7cc49a').setRanges([data(col)]).build()]));
    });
    // Nobody active for 3 days: the last action turns orange.
    var lastCol = sh.getRange(ut.top + 1, ut.cols, Math.max(1, ut.rows - 1), 1);
    sh.setConditionalFormatRules(sh.getConditionalFormatRules().concat([SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND(ISNUMBER(' + lastCol.getCell(1, 1).getA1Notation() + '),' +
        lastCol.getCell(1, 1).getA1Notation() + '<TODAY()-2)')
      .setBackground('#fde3b3').setRanges([lastCol]).build()]));
    sh.getRange(ut.top + 1, 5, ut.rows, 1).setNumberFormat('0.0"%"');
    sh.getRange(ut.top + 1, ut.cols - 1, ut.rows, 2).setNumberFormat('yyyy-mm-dd hh:mm');
  }

  // 3. Daily activity
  title('2. Actions per day (last ' + DASH_DAYS + ' days)', 'Darker green: more actions that day. Weekends are greyed.');
  var dayHeaders = ['Selector'].concat(f.days.map(function (d) {
    return Utilities.formatDate(new Date(d + 'T12:00:00'), TIME_ZONE, 'EEE d MMM');
  })).concat(['Total']);
  var dayRows = f.users.map(function (u) {
    var cells = f.days.map(function (d) { return u.days[d] || 0; });
    return [u.name].concat(cells).concat([cells.reduce(function (t, x) { return t + x; }, 0)]);
  });
  if (dayRows.length) {
    var totals = f.days.map(function (d, i) { return dayRows.reduce(function (t, r) { return t + r[i + 1]; }, 0); });
    dayRows.push(['Team'].concat(totals).concat([totals.reduce(function (t, x) { return t + x; }, 0)]));
  }
  var dt = table(dayHeaders, dayRows, 1);
  if (dayRows.length) {
    var grid = sh.getRange(dt.top + 1, 2, Math.max(1, dt.rows - 1), f.days.length);
    sh.setConditionalFormatRules(sh.getConditionalFormatRules().concat([SpreadsheetApp.newConditionalFormatRule()
      .setGradientMinpointWithValue('#ffffff', SpreadsheetApp.InterpolationType.NUMBER, '0')
      .setGradientMaxpoint('#0a6b3d').setRanges([grid]).build()]));
    f.days.forEach(function (d, i) {
      var wd = new Date(d + 'T12:00:00').getDay();
      if (wd === 0 || wd === 6) sh.getRange(dt.top, i + 2).setBackground(C.grey);
    });
    sh.getRange(dt.top + dt.rows, 1, 1, dt.cols).setFontWeight('bold');
  }

  // 4. Per institution
  title('3. Each institution', 'Current decisions and who worked on it.');
  var instRows = f.insts.map(function (it) {
    return [it.district, it.name, it.now.Shortlisted, it.now.Selected, it.now.Reserve, it.now['Not suitable'], it.now.Withdrawn,
      it.actions, Object.keys(it.selectors).sort().join(', '), it.last || ''];
  });
  var itab = table(['District', 'Institution', 'Shortlisted', 'Selected', 'Reserve', 'Not suitable', 'Withdrawn', 'Actions', 'Selectors',
    'Last action'], instRows, 2);
  if (instRows.length) sh.getRange(itab.top + 1, 10, instRows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');

  // 5. Charts, beside the tables
  if (userRows.length > 1) {
    var n = userRows.length - 1;
    var chartCol = ut.cols + 2;
    sh.insertChart(sh.newChart().setChartType(Charts.ChartType.BAR)
      .addRange(sh.getRange(ut.top, 1, n + 1, 1))
      .addRange(sh.getRange(ut.top, 7, n + 1, 1))
      .addRange(sh.getRange(ut.top, 15, n + 1, 1))
      .setOption('title', 'Status changes and document checks per selector').setOption('isStacked', true)
      .setOption('colors', [C.green, C.yellow]).setOption('legend', { position: 'bottom' })
      .setPosition(ut.top, chartCol, 0, 0).setOption('width', 620).setOption('height', Math.max(260, 60 + n * 28)).build());
    sh.insertChart(sh.newChart().setChartType(Charts.ChartType.COLUMN)
      .addRange(sh.getRange(dt.top, 1, 1, f.days.length + 1))
      .addRange(sh.getRange(dt.top + dt.rows, 1, 1, f.days.length + 1))
      .setTransposeRowsAndColumns(true)
      .setOption('title', 'Team actions per day').setOption('colors', [C.green]).setOption('legend', { position: 'none' })
      .setPosition(dt.top, chartCol, 0, 0).setOption('width', 620).setOption('height', 260).build());
  }

  sh.setColumnWidth(1, 190);
  sh.setColumnWidths(2, 2, 130);
  sh.setColumnWidths(4, userHeaders.length - 3, 92);
  sh.setFrozenRows(0);
  SpreadsheetApp.flush();
  return { users: f.users.length, actions: allActions };
}

/* =====================================================================
 * One-off data corrections
 *
 * Each correction runs once, on the first request after this version is
 * deployed (recorded in the script properties), and every changed cell is
 * logged in the "Corrections" tab with the old and the new value.
 * ===================================================================== */

var CORRECTIONS_SHEET = 'Corrections';
var CORRECTIONS_HEADERS = ['Timestamp', 'Correction', 'Tab', 'Reference or row', 'Column', 'From', 'To', 'Why'];
// Molteno, Sterkstroom and Dordrecht hospitals, and the municipalities they are
// in, are in Chris Hani District; the facility list had them under Joe Gqabi too.
var MOVE_TO_CHRIS_HANI = {
  id: 'move-to-chris-hani-2026-11-29',
  from: 'Joe Gqabi District', to: 'Chris Hani District',
  locals: ['Inxuba Yethemba Local Municipality', 'Enoch Mgijima Local Municipality', 'Emalahleni Local Municipality'],
  facilities: ['Molteno Hosp', 'Sterkstroom Hosp', 'Dordrecht Hosp'],
  why: 'Molteno Hosp (Inxuba Yethemba), Sterkstroom Hosp (Enoch Mgijima) and Dordrecht Hosp (Emalahleni) are in Chris Hani District, not Joe Gqabi District'
};

var SELECTION_PHONES = { id: 'selection-phones-2026-11-30' };
var USER_ADMINS = { id: 'user-admins-2026-12-18', usernames: ['nangamso.vukubi', 'viwe.makonco'] };
var CORRECTIONS = [
  { id: MOVE_TO_CHRIS_HANI.id, run: function () { return moveToChrisHani_(MOVE_TO_CHRIS_HANI); } },
  { id: SELECTION_PHONES.id, run: function () { return fillSelectionPhones_(); } },
  { id: USER_ADMINS.id, run: function () { return setUserAdmins_(USER_ADMINS); } }
];

/** The first user administrators: provincial users who manage the accounts on the website's Users page. */
function setUserAdmins_(c) {
  var sheet = getUsersSheet_(), now = new Date(), log = [], done = [];
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, USER_HEADERS.length).getDisplayValues();
  c.usernames.forEach(function (name) {
    var at = -1;
    rows.forEach(function (r, i) { if (String(r[0]).trim().toLowerCase() === name) at = i; });
    var why = 'User administrator for the Users page on the website';
    if (at === -1) { log.push([now, c.id, USERS_SHEET, name, 'User admin', '', '', 'Not done: there is no user ' + name]); return; }
    if (String(rows[at][UCOL.District - 1]).trim().toLowerCase() !== PROVINCIAL.toLowerCase()) {
      log.push([now, c.id, USERS_SHEET, name, 'User admin', '', '', 'Not done: ' + name + ' is not a provincial user']);
      return;
    }
    sheet.getRange(at + 2, UCOL['User admin']).setValue('Yes');
    log.push([now, c.id, USERS_SHEET, name, 'User admin', String(rows[at][UCOL['User admin'] - 1] || ''), 'Yes', why]);
    done.push(name);
  });
  var cs = headedSheet_(CORRECTIONS_SHEET, CORRECTIONS_HEADERS);
  var start = cs.getLastRow() + 1;
  cs.getRange(start, 1, log.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  cs.getRange(start, 1, log.length, CORRECTIONS_HEADERS.length).setValues(log);
  SpreadsheetApp.flush();
  return { admins: done };
}

function applyCorrections_() {
  var props = PropertiesService.getScriptProperties();
  var todo = CORRECTIONS.filter(function (c) { return !props.getProperty('correction:' + c.id); });
  if (!todo.length) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    todo.forEach(function (c) {
      if (props.getProperty('correction:' + c.id)) return;
      props.setProperty('correction:' + c.id, JSON.stringify(c.run()));
    });
    bumpApps_();
  } finally {
    lock.releaseLock();
  }
}

/**
 * The Selections tab did not have the applicants' phone numbers. Add the
 * Cellphone and Alternative number columns at the end and fill them from the
 * Applications tab, matched by reference number and checked against the ID
 * number. A row whose ID number does not match is left empty and listed in
 * the Corrections tab.
 */
function fillSelectionPhones_() {
  var why = 'Phone numbers added to the Selections tab from the Applications tab (matched by reference and ID number)';
  var sheet = selectionsSheet_();
  var n = sheet.getLastRow() - 1;
  var out = { filled: 0, mismatched: 0, notFound: 0 };
  var log = [], now = new Date();
  if (n > 0) {
    var apps = getSheet_();
    var vals = readRows_(apps, ['Reference', 'SouthAfricanID', 'CellphoneNumber', 'AlternativeNumber']);
    var col = {};
    HEADERS.forEach(function (h, i) { col[h] = i; });
    var byRef = {};
    vals.forEach(function (row) { byRef[String(row[col.Reference]).trim()] = row; });
    var sel = sheet.getRange(2, 1, n, 3).getValues();
    var phones = sel.map(function (r, i) {
      var ref = String(r[0]).trim();
      if (!ref) return ['', ''];
      var app = byRef[ref];
      var digits = function (v) { return String(v === undefined || v === null ? '' : v).replace(/\D/g, ''); };
      if (!app) {
        out.notFound++;
        log.push([now, SELECTION_PHONES.id, SEL_SHEET, ref + ' (row ' + (i + 2) + ')', 'Cellphone', '', '', 'Reference not found in Applications']);
        return ['', ''];
      }
      if (digits(app[col.SouthAfricanID]) !== digits(r[2])) {
        out.mismatched++;
        log.push([now, SELECTION_PHONES.id, SEL_SHEET, ref + ' (row ' + (i + 2) + ')', 'Cellphone', '', '',
          'ID number in Selections (' + digits(r[2]) + ') does not match Applications; left empty']);
        return ['', ''];
      }
      out.filled++;
      return [phoneText_(app[col.CellphoneNumber]), phoneText_(app[col.AlternativeNumber])];
    });
    var c = SEL_HEADERS.indexOf('Cellphone') + 1;
    sheet.getRange(2, c, n, 2).setNumberFormat('@').setValues(phones);
  }
  log.push([now, SELECTION_PHONES.id, SEL_SHEET, '', 'Cellphone, Alternative number', '', '',
    why + ': ' + out.filled + ' rows filled, ' + out.mismatched + ' ID number mismatches, ' + out.notFound + ' references not found']);
  var cs = headedSheet_(CORRECTIONS_SHEET, CORRECTIONS_HEADERS);
  var start = cs.getLastRow() + 1;
  cs.getRange(start, 1, log.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  cs.getRange(start, 1, log.length, CORRECTIONS_HEADERS.length).setValues(log);
  SpreadsheetApp.flush();
  return out;
}

/**
 * Applicants who live in one of the three municipalities but are recorded in
 * Joe Gqabi get Chris Hani as their district; so do Joe Gqabi applicants who
 * chose one of the three hospitals without a Joe Gqabi municipality. Statuses
 * and target reasons given at the three hospitals move with them.
 */
function moveToChrisHani_(c) {
  var now = new Date(), log = [];
  var facKeys = c.facilities.map(facilityKey_);
  var keepLocals = Object.keys(UNITS[c.from] || {});
  var counts = { applications: 0, selections: 0, reasons: 0 };

  var apps = getSheet_();
  var last = apps.getLastRow();
  if (last >= 2) {
    var col = function (h) { return HEADERS.indexOf(h) + 1; };
    var dist = apps.getRange(2, col('District'), last - 1, 1).getValues();
    var locs = apps.getRange(2, col('LocalMunicipality'), last - 1, 1).getValues();
    var facs = apps.getRange(2, col('NearestFacility'), last - 1, 1).getValues();
    var refs = apps.getRange(2, col('Reference'), last - 1, 1).getDisplayValues();
    for (var i = 0; i < dist.length; i++) {
      if (districtCode_(dist[i][0]) !== c.from) continue;
      var local = String(locs[i][0]).trim();
      var move = c.locals.indexOf(local) !== -1 ||
        (facKeys.indexOf(facilityKey_(facs[i][0])) !== -1 && keepLocals.indexOf(local) === -1);
      if (!move) continue;
      log.push([now, c.id, SHEET_NAME, refs[i][0], 'District', String(dist[i][0]), c.to, c.why]);
      dist[i][0] = c.to;
      counts.applications++;
    }
    if (counts.applications) apps.getRange(2, col('District'), last - 1, 1).setValues(dist);
  }

  // Selections and Target Reasons keep the district as shown ("Chris Hani District").
  var moveTab = function (name, headers, districtCol, instCol, key) {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
    var n = sheet ? sheet.getLastRow() - 1 : 0;
    if (n < 1) return;
    var vals = sheet.getRange(2, 1, n, headers.length).getValues();
    vals.forEach(function (row, j) {
      if (districtCode_(row[districtCol]) !== c.from) return;
      if (facKeys.indexOf(facilityKey_(row[instCol])) === -1) return;
      sheet.getRange(j + 2, districtCol + 1).setValue(displayDistrict_(c.to));
      log.push([now, c.id, name, String(row[districtCol === 0 ? instCol : 0]) + ' (row ' + (j + 2) + ')', headers[districtCol], String(row[districtCol]),
        displayDistrict_(c.to), c.why]);
      counts[key]++;
    });
  };
  moveTab(SEL_SHEET, SEL_HEADERS, 3, 4, 'selections');
  moveTab(TREASON_SHEET, TREASON_HEADERS, 0, 1, 'reasons');

  var sheet = headedSheet_(CORRECTIONS_SHEET, CORRECTIONS_HEADERS);
  if (!log.length) log.push([now, c.id, '', '', '', '', '', c.why + '. Nothing needed changing.']);
  var start = sheet.getLastRow() + 1;
  sheet.getRange(start, 1, log.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.getRange(start, 1, log.length, CORRECTIONS_HEADERS.length).setValues(log);
  if (counts.selections || counts.reasons || counts.applications) {
    var hist = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS);
    var h = hist.getLastRow() + 1;
    hist.getRange(h, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    hist.getRange(h, 1, 1, SEL_LOG_HEADERS.length).setValues([[now, '', '', c.facilities.join(', '), c.from, c.to,
      safeCell_(c.why + ': ' + counts.applications + ' applications, ' + counts.selections + ' statuses and ' + counts.reasons +
        ' target reasons moved (see the Corrections tab)'), 'System correction']]);
  }
  SpreadsheetApp.flush();
  return counts;
}

/* =====================================================================
 * Web app
 * ===================================================================== */

/** Opening the Web App URL in a browser shows that it is alive. */
function doGet() {
  // "uploads" and "capture" tell the website which features this version has.
  return json_({ ok: true, service: 'EPWP general worker applications', uploads: true, capture: true, accountRequests: true,
    download: true, dashboard: true, selection: true, verification: true, documents: true, contracts: true, employeeDocuments: true,
    appointed: true, bulkContracts: true, contractPacks: true, removeUploads: true, userAdmin: true });
}

function doPost(e) {
  var data;
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 20000000) throw new Error('bad payload');
    data = JSON.parse(raw);
  } catch (err) {
    return json_({ ok: false, error: 'invalid', message: 'The form data could not be read.' });
  }

  try {
    try { applyCorrections_(); } catch (err) { console.error(err); }   // tried again on the next request
    switch (data.action) {
      case 'login': return json_(login_(data));
      case 'request-account': return json_(requestAccount_(data));
      case 'places': return json_({ ok: true, districts: placeList_() });
      case 'users': return json_(usersList_(data, sessionUser_(data.token)));
      case 'user-decide': return json_(userDecide_(data, sessionUser_(data.token)));
      case 'user-reset': return json_(userReset_(data, sessionUser_(data.token)));
      case 'user-update': return json_(userUpdate_(data, sessionUser_(data.token)));
      case 'user-download': return json_(userDownload_(data, sessionUser_(data.token)));
      case 'logout': return json_(logout_(data));
      case 'lookup': return json_(lookup_(data));
      case 'capture': return json_(saveApplication_(data, sessionUser_(data.token)));
      case 'list': return json_(list_(data, sessionUser_(data.token)));
      case 'export': return json_(export_(data, sessionUser_(data.token)));
      case 'stats': return json_(stats_(data, sessionUser_(data.token)));
      case 'institutions': return json_(institutions_(data, sessionUser_(data.token)));
      case 'pool': return json_(pool_(data, sessionUser_(data.token)));
      case 'select': return json_(select_(data, sessionUser_(data.token)));
      case 'verify': return json_(verify_(data, sessionUser_(data.token)));
      case 'contract': return json_(contract_(data, sessionUser_(data.token)));
      case 'appointed': return json_(appointed_(data, sessionUser_(data.token)));
      case 'contract-details': return json_(contractDetails_(data, sessionUser_(data.token)));
      case 'bulk-contracts': return json_(bulkContracts_(data, sessionUser_(data.token)));
      case 'bulk-sent': return json_(bulkSent_(data, sessionUser_(data.token)));
      case 'employee-upload': return json_(employeeUpload_(data, sessionUser_(data.token)));
      case 'employee-document': return json_(employeeDocument_(data, sessionUser_(data.token)));
      case 'employee-remove': return json_(employeeRemove_(data, sessionUser_(data.token)));
      case 'target-reason': return json_(targetReason_(data, sessionUser_(data.token)));
      case 'document': return json_(document_(data, sessionUser_(data.token)));
      case 'selectors': return json_(selectorsReport_(data, sessionUser_(data.token)));
      default: return json_(saveApplication_(data, null));
    }
  } catch (err) {
    if (err && err.authError) {
      return json_({ ok: false, error: 'auth', message: 'Your sign-in has ended. Please sign in again.' });
    }
    console.error(err);
    return json_({ ok: false, error: 'server', message: 'Something went wrong. Please try again.' });
  }
}

/* ---------- applications ---------- */

/**
 * Saves one application. user is null for an online application, or the
 * signed-in staff member for a captured paper application.
 */
function saveApplication_(data, user) {
  var captured = !!user;

  if (!captured) {
    // Honeypot: real applicants never fill this hidden field in.
    if (data.website) return { ok: true, ref: makeReference_(new Date(), 0) };
    if (new Date().getTime() > new Date(CLOSING).getTime()) {
      return { ok: false, error: 'closed', message: 'Applications are closed.' };
    }
  }

  var record = clean_(data);
  var capture = captured ? cleanCapture_(data) : null;
  if (captured && record.District && !canSee_(user, record.District)) {
    return { ok: false, error: 'invalid', message: 'You can only capture applications from ' + user.district + '.' };
  }
  var problem = validate_(record, data, captured) ||
    (captured ? validateCapture_(capture) : '') ||
    validateDocuments_(data.Documents, !captured);
  if (problem) return { ok: false, error: 'invalid', message: problem };

  var saved = {};
  var lock = null;
  try {
    // Refuse a repeat application before spending time on the uploads.
    var early = findApplication_(getSheet_(), record.SouthAfricanID);
    if (early) return duplicateReply_(early, record.Surname, user);

    // Saving to Drive is slow, so it is done before taking the lock.
    saved = saveDocuments_(record, data.Documents);

    lock = LockService.getScriptLock();
    try {
      lock.waitLock(25000);
    } catch (err) {
      lock = null;
      trash_(saved);
      return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
    }

    var sheet = getSheet_();
    var duplicate = findApplication_(sheet, record.SouthAfricanID);
    if (duplicate) {
      trash_(saved);
      return duplicateReply_(duplicate, record.Surname, user);
    }

    var lastRow = sheet.getLastRow();
    var now = new Date();
    var ref = makeReference_(now, nextNumber_(lastRow));
    nameDocuments_(saved, ref, record);

    var values = { Timestamp: now, Reference: ref };
    FIELDS.forEach(function (f) { values[f] = safeCell_(record[f]); });
    values.Consent = captured ? 'Yes (signed on paper form)' : 'Yes';
    DOCUMENTS.forEach(function (key, i) { values[DOCUMENT_HEADERS[i]] = saved[key] ? saved[key].getUrl() : ''; });
    values['Channel'] = captured ? 'Captured' : 'Online';
    if (captured) {
      values['Captured By'] = safeCell_(user.name + ' (' + user.username + ')');
      values['Captured By District'] = safeCell_(user.district);
      values['Date Received'] = capture.ReceivedDate;
      values['Received At'] = safeCell_(capture.ReceivedAt);
      values['Paper Documents'] = capture.PaperDocuments;
    }
    var row = HEADERS.map(function (h) { return values[h] === undefined ? '' : values[h]; });

    // Keep ID numbers, cellphone numbers and ward numbers as text so that
    // leading zeros survive and long numbers are not rounded.
    sheet.getRange(lastRow + 1, 2, 1, HEADERS.length - 1).setNumberFormat('@');
    sheet.getRange(lastRow + 1, 1, 1, HEADERS.length).setValues([row]);
    SpreadsheetApp.flush();
    bumpApps_();

    return { ok: true, ref: ref, submitted: formatWhen_(now) };
  } catch (err) {
    trash_(saved);
    throw err;
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Is there already an application for this ID number? Applicants must also
 * give the surname, and only see the reference number when it matches, so
 * that typing in someone else's ID number reveals nothing useful.
 * Signed-in staff see the full details.
 */
function lookup_(data) {
  var id = String(data.SouthAfricanID || '').replace(/\D/g, '');
  if (!idBirthDate_(id)) return { ok: false, error: 'invalid', message: 'The ID number is not valid.' };
  var user = data.token ? sessionUser_(data.token) : null;
  var found = findApplication_(getSheet_(), id);
  if (!found) return { ok: true, found: false };
  var reply = duplicateReply_(found, String(data.Surname || ''), user);
  reply.ok = true;
  reply.found = true;
  return reply;
}

/**
 * What to say about an existing application. staff is the signed-in user, or
 * null for the public. Applicants only get details when the surname matches.
 * Staff only get details for applicants in their own district; for another
 * district they are told just that, so that nobody captures it twice.
 */
function duplicateReply_(found, surname, staff) {
  var reply = {
    ok: false,
    error: 'duplicate',
    message: 'An application with this ID number has already been received.'
  };
  if (staff && !canSee_(staff, found.district)) {
    reply.otherDistrict = displayDistrict_(found.district) || 'another district';
    return reply;
  }
  if (!staff && !sameSurname_(found.surname, surname)) return reply;

  reply.ref = found.ref;
  reply.channel = found.channel;
  reply.submitted = found.when;
  if (found.channel === 'Captured') {
    var district = displayDistrict_(found.capturedDistrict);
    reply.office = found.receivedAt || (district ? 'the ' + district + ' office' : '');
    reply.received = found.dateReceived;
  }
  if (staff) {
    reply.applicant = found.name + ' ' + found.surname;
    reply.capturedBy = found.capturedBy;
  }
  return reply;
}

function sameSurname_(a, b) {
  var norm = function (s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, ''); };
  return !!norm(b) && norm(a) === norm(b);
}

/* ---------- staff sign-in ---------- */

function login_(data) {
  var username = String(data.username || '').trim().toLowerCase();
  var password = String(data.password || '');
  var wrong = { ok: false, error: 'login', message: 'The username or password is not correct.' };
  if (!username || !password) return wrong;

  var cache = CacheService.getScriptCache();
  var failKey = 'fail:' + username;
  var fails = Number(cache.get(failKey)) || 0;
  if (fails >= MAX_FAILED_LOGINS) {
    return { ok: false, error: 'locked', message: 'Too many wrong passwords. Wait 15 minutes, or ask the administrator to reset your password.' };
  }

  var user = findUser_(username);
  if (!user || !user.hash || hashPassword_(password, user.salt) !== user.hash) {
    cache.put(failKey, String(fails + 1), LOCK_SECONDS);
    return wrong;
  }
  if (user.status === PENDING) {
    return { ok: false, error: 'pending', message: 'Your account request has not been approved yet. Hand in your signed paper registration form to your EPWP District Coordinator. You can sign in once the administrator has approved it.' };
  }
  if (!user.active) {
    return { ok: false, error: 'login', message: 'This account has been switched off. Contact the administrator.' };
  }
  if (!user.provincial && !user.districtCode) {
    return { ok: false, error: 'login', message: 'Your account does not have a district yet. Ask the administrator to choose one in the Users tab.' };
  }

  cache.remove(failKey);
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('session:' + token, JSON.stringify({ username: user.username }), SESSION_SECONDS);
  getUsersSheet_().getRange(user.row, UCOL['Last sign-in']).setValue(new Date());

  return {
    ok: true,
    token: token,
    name: user.name,
    district: user.district,
    districtCode: user.districtCode,
    provincial: user.provincial,
    canSelect: !!user.canSelect,
    canUpload: !!user.canUpload,
    institution: user.institution,
    local: user.local,
    userAdmin: !!user.userAdmin,
    pendingUsers: user.userAdmin ? pendingCount_() : 0,
    districts: DISTRICTS.map(function (d) { return { code: d[0], name: d[1] }; }),
    username: user.username,
    expires: Date.now() + SESSION_SECONDS * 1000
  };
}

/** A capturer asks for an account. It stays "Pending" until the administrator approves it. */
function requestAccount_(data) {
  if (data.website) return { ok: true };   // honeypot
  var text = function (v, max) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); };
  var phoneNo = function (v) { return text(v, 20).replace(/[^\d+]/g, '').replace(/^\+27/, '0'); };
  var r = {
    title: text(data.Title, 10),
    first: text(data.FirstNames, 80),
    surname: text(data.Surname, 80),
    persal: text(data.Persal, 20).replace(/\s/g, ''),
    job: text(data.JobTitle, 100),
    office: text(data.Office, 200),
    work: phoneNo(data.WorkPhone),
    cell: phoneNo(data.Cellphone),
    email: text(data.Email, 120),
    access: text(data.Access, 40),
    username: text(data.Username, 40).toLowerCase(),
    password: String(data.Password || ''),
    local: text(data.Local, 80),
    institution: text(data.Institution, 120)
  };
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  if (['Mr', 'Ms', 'Mrs', 'Dr'].indexOf(r.title) === -1) return bad('Choose your title.');
  if (!r.first || !r.surname) return bad('Enter your first name(s) and surname.');
  if (!/^[A-Za-z0-9]{5,12}$/.test(r.persal)) return bad('Enter your Persal or employee number (5 to 12 letters or numbers).');
  if (!r.job) return bad('Enter your job title.');
  if (!r.office) return bad('Enter the office or facility where you work.');
  if (!/^0\d{9}$/.test(r.cell)) return bad('The cellphone number must have 10 digits and start with 0.');
  if (r.work && !/^0\d{9}$/.test(r.work)) return bad('The work telephone number must have 10 digits and start with 0.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return bad('Enter a valid email address.');
  var access = r.access.toLowerCase() === PROVINCIAL.toLowerCase() ? PROVINCIAL : displayDistrict_(districtCode_(r.access));
  if (!access) return bad('Choose the district you capture for.');
  if (access === PROVINCIAL) { r.local = ''; r.institution = ''; }
  else if (data.Local !== undefined) {   // the form of an earlier version did not ask for these
    var place = checkPlace_(districtCode_(access), r.local, r.institution);
    if (place) return bad(place);
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(r.username)) return bad('The username can only use letters, numbers, dots or dashes (3 to 40, no spaces).');
  if (r.password.length < MIN_PASSWORD) return bad('The password must have at least ' + MIN_PASSWORD + ' characters.');
  if (r.password.toLowerCase().indexOf(r.username) !== -1) return bad('The password may not contain your username.');
  if (data.Agree !== true) return bad('Tick the box to confirm the declaration.');

  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) {
    return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
  }
  try {
    if (findUser_(r.username)) return bad('That username is already taken. Choose another one, for example by adding your initials.');
    var sheet = getUsersSheet_();
    var last = sheet.getLastRow();
    var statuses = last < 2 ? [] : sheet.getRange(2, UCOL.Active, last - 1, 1).getDisplayValues();
    var waiting = statuses.filter(function (row) { return row[0] === PENDING; }).length;
    if (waiting >= MAX_PENDING) {
      return { ok: false, error: 'busy', message: 'Too many requests are waiting for approval. Please try again later.' };
    }
    var salt = Utilities.getUuid();
    var fullName = r.first + ' ' + r.surname;
    appendUser_({
      'Username': r.username, 'Full name': safeCell_(fullName), 'District': access, 'Active': PENDING,
      'Password hash': hashPassword_(r.password, salt), 'Salt': salt,
      'Title': r.title, 'Persal number': safeCell_(r.persal), 'Job title': safeCell_(r.job),
      'Office': safeCell_(r.office), 'Work phone': r.work, 'Cellphone': r.cell, 'Email': safeCell_(r.email),
      'Requested on': new Date(), 'Paper form received': 'No',
      'Local municipality': safeCell_(r.local), 'Institution': safeCell_(r.institution)
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  notifyAdmin_(r, access);
  return { ok: true, username: r.username };
}

/** Emails the spreadsheet owner and the user administrators about a new account request. Never stops the request. */
function notifyAdmin_(r, access) {
  try {
    var to = userAdminEmails_();
    if (!to.length) return;
    MailApp.sendEmail(to.join(','), 'EPWP: new account request from ' + r.first + ' ' + r.surname,
      'A new account has been requested on the EPWP system.\n\n' +
      'Name: ' + r.title + ' ' + r.first + ' ' + r.surname + '\n' +
      'Username: ' + r.username + '\n' +
      'District: ' + access + '\n' +
      (access !== PROVINCIAL ? 'Works at: ' + (r.institution ? r.institution + ' (' + r.local + ')' :
        r.local ? r.local + ' local municipality office (all its facilities)' : 'District office (all facilities)') + '\n' : '') +
      'Persal number: ' + r.persal + '\n' +
      'Job title: ' + r.job + '\n' +
      'Office: ' + r.office + '\n' +
      'Cellphone: ' + r.cell + '\n' +
      'Email: ' + r.email + '\n\n' +
      'When the signed paper registration form has been received, approve it on the Users page: ' + USERS_PAGE + '\n' +
      'The person gets an email as soon as it is approved.');
  } catch (err) {
    console.error(err);
  }
}

/** The spreadsheet owner (or ADMIN_EMAIL) and every active user administrator with an email address. */
function userAdminEmails_() {
  var list = [];
  var add = function (e) { e = String(e || '').trim(); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && list.indexOf(e.toLowerCase()) === -1) list.push(e.toLowerCase()); };
  try { add(ADMIN_EMAIL || Session.getEffectiveUser().getEmail()); } catch (err) { /* ignore */ }
  userRows_().forEach(function (u) { if (u.admin && u.status === 'Yes') add(u.email); });
  return list;
}

function logout_(data) {
  if (data.token) CacheService.getScriptCache().remove('session:' + data.token);
  return { ok: true };
}

/** The signed-in user for a token. Throws an auth error if there is none. */
function sessionUser_(token) {
  var fail = function () { var err = new Error('auth'); err.authError = true; throw err; };
  if (!token || !/^[a-f0-9]{64}$/.test(String(token))) fail();
  var stored = CacheService.getScriptCache().get('session:' + token);
  if (!stored) fail();
  // Look the user up again so that switching an account off takes effect at once.
  var user = findUser_(JSON.parse(stored).username);
  if (!user || !user.active || (!user.provincial && !user.districtCode)) fail();
  return user;
}

function getUsersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(USERS_SHEET) || ss.insertSheet(USERS_SHEET);
  var width = sheet.getLastColumn();
  var current = width ? sheet.getRange(1, 1, 1, width).getDisplayValues()[0].join('|') : '';
  if (current !== USER_HEADERS.join('|')) {
    // New sheet, or one from an earlier version: (re)write the headings.
    // New columns are only ever added at the end, so existing rows stay valid.
    sheet.getRange(1, 1, 1, USER_HEADERS.length)
      .setValues([USER_HEADERS])
      .setFontWeight('bold')
      .setBackground('#0a6b3d')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    var rows = sheet.getMaxRows() - 1;
    sheet.getRange(2, UCOL.District, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(DISTRICTS.map(function (d) { return d[1]; }).concat([PROVINCIAL]), true)
      .setAllowInvalid(false).build());
    sheet.getRange(2, UCOL.Active, rows, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList([PENDING, 'Yes', 'No'], true).setAllowInvalid(false).build());
    sheet.getRange(2, UCOL['Paper form received'], rows, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Yes', 'No'], true).setAllowInvalid(false).build());
    ['Selection access', 'Upload access', 'User admin'].forEach(function (h) {
      sheet.getRange(2, UCOL[h], rows, 1).setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(['Yes', 'No'], true).setAllowInvalid(false).build());
    });
  }
  return sheet;
}

function findUser_(username) {
  var sheet = getUsersSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var rows = sheet.getRange(2, 1, last - 1, USER_HEADERS.length).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === username) {
      var access = String(rows[i][2]).trim();
      var yes = function (h) { return /^(yes|y|true)$/i.test(String(rows[i][UCOL[h] - 1] || '').trim()); };
      return {
        row: i + 2,
        username: String(rows[i][0]).trim().toLowerCase(),
        name: rows[i][1],
        district: access,
        provincial: access.toLowerCase() === PROVINCIAL.toLowerCase(),
        districtCode: districtCode_(access),
        status: String(rows[i][UCOL.Active - 1]).trim(),
        active: /^(yes|y|true)$/i.test(String(rows[i][UCOL.Active - 1]).trim()),
        hash: rows[i][UCOL['Password hash'] - 1],
        salt: rows[i][UCOL.Salt - 1],
        canSelect: yes('Selection access'),
        // Employee documents (signed contracts, bank details, attendance registers): HR and the uploaders.
        canUpload: yes('Upload access') || yes('Selection access'),
        // Only for a district user who works at one institution: they see and upload for that institution only.
        local: access.toLowerCase() === PROVINCIAL.toLowerCase() ? '' : String(rows[i][UCOL['Local municipality'] - 1] || '').trim(),
        institution: access.toLowerCase() === PROVINCIAL.toLowerCase() ? '' : String(rows[i][UCOL.Institution - 1] || '').trim(),
        // Manages the accounts on the website's Users page. Provincial users only.
        userAdmin: yes('User admin') && access.toLowerCase() === PROVINCIAL.toLowerCase()
      };
    }
  }
  return null;
}

function hashPassword_(password, salt) {
  var value = salt + ':' + password;
  for (var i = 0; i < HASH_ROUNDS; i++) {
    value = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value + ':' + salt, Utilities.Charset.UTF_8)
      .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
  }
  return value;
}

/** A random password that is easy to read out: for example "Kq7m-Xp4t-Rw9z". */
function newPassword_() {
  var letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  var digits = '23456789';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  var parts = [];
  for (var p = 0; p < 3; p++) {
    var part = '';
    for (var i = 0; i < 4; i++) {
      var b = bytes[p * 4 + i] & 0xff;
      part += i === 2 ? digits.charAt(b % digits.length) : letters.charAt(b % letters.length);
    }
    parts.push(part);
  }
  return parts.join('-');
}

/* =====================================================================
 * Users page on the website: the user administrators (provincial users
 * with "User admin" = Yes) approve or decline account requests, reset
 * passwords, switch accounts off and on, and set the upload right. Every
 * change is in the "User Accounts Log" tab. Selection access and user
 * administration are only given in the Sheet, by the system owner.
 * ===================================================================== */

/** Districts, their local municipalities and the institutions with posts in each, for the account forms. */
function placeList_() {
  ensureAllocationTabs_();
  var allocs = allocations_();
  return DISTRICTS.map(function (d) {
    var locals = Object.keys(UNITS[d[0]] || {});
    allocs.forEach(function (a) { if (a.district === d[0] && a.local && locals.indexOf(a.local) === -1) locals.push(a.local); });
    locals.sort();
    return { code: d[0], name: d[1], locals: locals.map(function (l) {
      return { name: l, institutions: allocs.filter(function (a) { return a.district === d[0] && a.local === l; })
        .map(function (a) { return a.name; }).sort() };
    }) };
  });
}

/**
 * Where a district user works, and so which institutions they see and upload for:
 * the district office (no local municipality, no institution) sees the whole district;
 * a local municipality office (local, no institution) the institutions of that municipality;
 * facility staff (local and institution) only their own institution.
 */
function inUserPlace_(user, a) {
  if (user.provincial) return true;
  if (user.institution) return a.name === user.institution;
  if (user.local) return a.local === user.local;
  return true;
}
function userPlaceName_(user) {
  return user.provincial ? '' : user.institution || (user.local ? user.local + ' (local municipality office)' : '');
}

/** '' when the place belongs to the district, else what is wrong. No local municipality: the district office. */
function checkPlace_(code, local, institution) {
  var d = placeList_().filter(function (x) { return x.code === code; })[0];
  if (!d) return 'Choose the district.';
  if (!local) return institution ? 'Choose the local municipality of the facility.' : '';
  var l = d.locals.filter(function (x) { return x.name === local; })[0];
  if (!l) return 'Choose the local municipality where you work.';
  if (institution && l.institutions.indexOf(institution) === -1) return 'Choose the institution (facility) where you work.';
  return '';
}

/** Every account, as shown on the Users page (never the password hash). */
function userRows_() {
  var sheet = getUsersSheet_();
  var last = sheet.getLastRow();
  var range = last < 2 ? null : sheet.getRange(2, 1, last - 1, USER_HEADERS.length);
  var rows = range ? range.getDisplayValues() : [], raw = range ? range.getValues() : [];
  var yes = function (v) { return /^(yes|y|true)$/i.test(String(v || '').trim()); };
  return rows.map(function (r, i) {
    var decided = raw[i][UCOL['Approved on'] - 1] || raw[i][UCOL['Requested on'] - 1];
    var get = function (h) { return String(r[UCOL[h] - 1] || '').trim(); };
    // Dates always as yyyy-MM-dd HH:mm, whatever the cell's format (for sorting and the date filters).
    var when = function (h) {
      var v = raw[i][UCOL[h] - 1];
      return v instanceof Date ? Utilities.formatDate(v, TIME_ZONE, 'yyyy-MM-dd HH:mm') : get(h);
    };
    var access = get('District');
    var status = get('Active');
    return {
      row: i + 2, username: get('Username').toLowerCase(), name: get('Full name'), title: get('Title'), access: access,
      provincial: access.toLowerCase() === PROVINCIAL.toLowerCase(), local: get('Local municipality'), institution: get('Institution'),
      status: status === PENDING ? PENDING : yes(status) ? 'Yes' : 'No', persal: get('Persal number'), job: get('Job title'),
      office: get('Office'), work: get('Work phone'), cell: get('Cellphone'), email: get('Email'), requestedOn: when('Requested on'),
      paperForm: get('Paper form received'), approvedBy: get('Approved by'), approvedOn: when('Approved on'),
      lastSignIn: when('Last sign-in'), selection: yes(get('Selection access')), upload: yes(get('Upload access')),
      admin: yes(get('User admin')) && access.toLowerCase() === PROVINCIAL.toLowerCase(),
      declined: status !== PENDING && !yes(status) && /\(declined\)/i.test(get('Approved by')),
      decidedOn: decided instanceof Date ? decided.getTime() : decided ? new Date(decided).getTime() || 0 : 0
    };
  }).filter(function (u) { return u.username; });
}

function pendingCount_() {
  try { return userRows_().filter(function (u) { return u.status === PENDING; }).length; } catch (err) { return 0; }
}

function notUserAdmin_(user) {
  return user.userAdmin ? null : { ok: false, error: 'forbidden', message: 'Only the provincial user administrators can manage user accounts.' };
}

function logUserChange_(user, username, action, detail) {
  var sheet = headedSheet_(USER_LOG_SHEET, USER_LOG_HEADERS);
  var r = sheet.getLastRow() + 1;
  sheet.getRange(r, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sheet.getRange(r, 1, 1, USER_LOG_HEADERS.length).setValues([[new Date(), safeCell_(user.name + ' (' + user.username + ')'),
    username, action, safeCell_(detail)]]);
}

/** The Users page: every account, requests waiting first. */
function usersList_(data, user) {
  var no = notUserAdmin_(user);
  if (no) return no;
  // Requests declined before USERS_DECLINED_SHOWN_FROM only confuse: they are left off (they stay in the Sheet).
  var from = USERS_DECLINED_SHOWN_FROM.getTime();
  var all = userRows_();
  var list = all.filter(function (u) { return !(u.declined && u.decidedOn < from); })
    .map(function (u) { delete u.row; delete u.decidedOn; return u; });
  return { ok: true, users: list, pending: list.filter(function (u) { return u.status === PENDING; }).length,
    me: user.username, places: placeList_(), history: userHistory_(all) };
}

/**
 * Everything that happened to the accounts, newest first: every change in the User Accounts Log, and
 * from the Users tab what happened before that log existed (the request, and an approval, decline or
 * account made in the Sheet). Each event carries the account's place now, for the place filters.
 */
function userHistory_(users) {
  var byName = {};
  users.forEach(function (u) { byName[u.username] = u; });
  var fmt = function (v) { return v instanceof Date ? Utilities.formatDate(v, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(v || ''); };
  var events = [], decided = {};
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(USER_LOG_SHEET);
  var n = sheet ? sheet.getLastRow() - 1 : 0;
  (n > 0 ? sheet.getRange(2, 1, n, USER_LOG_HEADERS.length).getValues() : []).forEach(function (r) {
    var name = String(r[2] || '').trim().toLowerCase(), action = String(r[3] || '');
    if (action === 'Approved' || action === 'Declined') decided[name] = 1;
    events.push({ on: fmt(r[0]), by: String(r[1] || ''), username: name, action: action, detail: String(r[4] || ''), source: 'Users page' });
  });
  users.forEach(function (u) {
    if (u.requestedOn) {
      events.push({ on: u.requestedOn, by: u.name + ' (' + u.username + ')', username: u.username, action: 'Requested an account',
        detail: 'Asked for ' + u.access + (u.provincial ? '' : ', ' + (u.institution || (u.local ? u.local + ' (local municipality office)' : 'district office'))),
        source: 'Users tab' });
    }
    if (u.approvedOn && !decided[u.username]) {
      var added = /added by administrator/i.test(u.approvedBy);
      events.push({ on: u.approvedOn, by: u.approvedBy.replace(/ \((declined|added by administrator)\)$/i, ''), username: u.username,
        action: added ? 'Account made in the Sheet' : u.declined ? 'Declined' : 'Approved',
        detail: added ? '' : 'In the Sheet' + (u.paperForm === 'Yes' ? '; signed paper form received' : ''), source: 'Users tab' });
    }
  });
  events.forEach(function (e) {
    var u = byName[e.username];
    e.name = u ? u.name : '';
    e.access = u ? u.access : ''; e.local = u ? u.local : ''; e.institution = u ? u.institution : '';
    e.provincial = !!(u && u.provincial);
  });
  events.sort(function (a, b) { return a.on < b.on ? 1 : a.on > b.on ? -1 : 0; });
  return events;
}

/** Logs that a user administrator downloaded the user list or the account history (they hold staff contact details). */
function userDownload_(data, user) {
  var no = notUserAdmin_(user);
  if (no) return no;
  var what = data.what === 'history' ? 'account history' : 'user list';
  var detail = 'Downloaded the ' + what + ' to Excel: ' + Math.max(0, Math.floor(Number(data.rows) || 0)) + ' rows' +
    (data.filters ? ' (' + String(data.filters).slice(0, 200) + ')' : '');
  withLock_(function () { logUserChange_(user, '', 'Downloaded', detail); });
  return { ok: true };
}

/** Approves or declines an account request. Approving needs the signed paper form. The person is emailed. */
function userDecide_(data, user) {
  var no = notUserAdmin_(user);
  if (no) return no;
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var approve = data.approve === true;
  if (approve && data.paperForm !== true) return bad('Tick that the signed paper registration form, approved by the supervisor, was received.');
  var reason = String(data.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  var name = String(data.username || '').trim().toLowerCase();
  var u = withLock_(function () {
    var t = userRows_().filter(function (x) { return x.username === name; })[0];
    if (!t) return { message: 'There is no request from ' + name + '. Refresh the page.' };
    if (t.status !== PENDING) return { message: 'The request of ' + t.name + ' was already dealt with. Refresh the page.' };
    var sheet = getUsersSheet_(), set = function (h, v) { sheet.getRange(t.row, UCOL[h]).setValue(v); };
    set('Active', approve ? 'Yes' : 'No');
    set('Paper form received', approve ? 'Yes' : t.paperForm || 'No');
    set('Approved by', safeCell_(user.name + ' (' + user.username + ')' + (approve ? '' : ' (declined)')));
    sheet.getRange(t.row, UCOL['Approved on']).setNumberFormat('yyyy-mm-dd hh:mm').setValue(new Date());
    if (approve) {
      set('Upload access', data.upload === false ? 'No' : 'Yes');
      if (!t.selection) set('Selection access', 'No');
    }
    logUserChange_(user, name, approve ? 'Approved' : 'Declined', approve ?
      'Signed paper form received. Upload access: ' + (data.upload === false ? 'No' : 'Yes') : reason || 'No reason given');
    SpreadsheetApp.flush();
    return t;
  });
  if (u.message) return bad(u.message);
  var emailed = false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) {
    try {
      MailApp.sendEmail(u.email, approve ? 'EPWP: your account has been approved' : 'EPWP: your account request',
        'Dear ' + u.name + ',\n\n' + (approve ?
          'Your EPWP account has been approved. Sign in at ' + SIGN_IN_PAGE + ' with your username "' + u.username +
          '" and the password you chose when you asked for the account.\n\nKeep your password secret, and keep applicants\' ' +
          'personal information confidential (POPIA).' :
          'Your request for an EPWP account (username "' + u.username + '") was not approved.' + (reason ? '\n\nReason: ' + reason : '') +
          '\n\nContact your EPWP District Coordinator if you have questions.') +
        '\n\nEPWP, Eastern Cape Department of Health');
      emailed = true;
    } catch (err) { console.error(err); }
  }
  return { ok: true, emailed: emailed, email: u.email };
}

/** A new password for someone who forgot theirs, shown once to the administrator. Also unlocks the account. */
function userReset_(data, user) {
  var no = notUserAdmin_(user);
  if (no) return no;
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var name = String(data.username || '').trim().toLowerCase();
  var t = userRows_().filter(function (x) { return x.username === name; })[0];
  if (!t) return bad('There is no user ' + name + '. Refresh the page.');
  if (t.status === PENDING) return bad('Approve or decline the request first.');
  if (t.admin && name !== user.username) return bad('The password of another user administrator can only be reset in the Sheet, by the system owner.');
  var password = newPassword_(), salt = Utilities.getUuid();
  withLock_(function () {
    getUsersSheet_().getRange(t.row, UCOL['Password hash'], 1, 2).setValues([[hashPassword_(password, salt), salt]]);
    logUserChange_(user, name, 'Password reset', 'New password given to the user by ' + user.name);
    SpreadsheetApp.flush();
  });
  CacheService.getScriptCache().remove('fail:' + name);
  return { ok: true, password: password, username: name };
}

/**
 * Changes an account: switched on or off, upload access, selection access taken away (it is only
 * given in the Sheet), district, local municipality and institution. Not for user administrators.
 */
function userUpdate_(data, user) {
  var no = notUserAdmin_(user);
  if (no) return no;
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var name = String(data.username || '').trim().toLowerCase();
  if (name === user.username) return bad('You cannot change your own account here.');
  var out = withLock_(function () {
    var t = userRows_().filter(function (x) { return x.username === name; })[0];
    if (!t) return { message: 'There is no user ' + name + '. Refresh the page.' };
    if (t.status === PENDING) return { message: 'Approve or decline the request first.' };
    if (t.admin) return { message: 'A user administrator can only be changed in the Sheet, by the system owner.' };
    var want = {
      'Active': data.active === undefined ? t.status : data.active === true ? 'Yes' : 'No',
      'Upload access': data.upload === undefined ? (t.upload ? 'Yes' : 'No') : data.upload === true ? 'Yes' : 'No',
      'Selection access': t.selection && data.selection === false ? 'No' : (t.selection ? 'Yes' : 'No'),
      'District': t.access, 'Local municipality': t.local, 'Institution': t.institution
    };
    if (data.access !== undefined && !t.provincial) {
      var access = displayDistrict_(districtCode_(data.access));
      if (!access) return { message: 'Choose the district.' };
      var local = String(data.local || '').trim(), inst = String(data.institution || '').trim();
      var wrong = checkPlace_(districtCode_(access), local, inst);
      if (wrong) return { message: wrong };
      want.District = access; want['Local municipality'] = local; want.Institution = inst;
    }
    var was = { 'Active': t.status, 'Upload access': t.upload ? 'Yes' : 'No', 'Selection access': t.selection ? 'Yes' : 'No',
      'District': t.access, 'Local municipality': t.local, 'Institution': t.institution };
    var changes = [], sheet = getUsersSheet_();
    Object.keys(want).forEach(function (h) {
      if (String(want[h]) === String(was[h])) return;
      sheet.getRange(t.row, UCOL[h]).setValue(safeCell_(want[h]));
      changes.push(h + ': ' + (was[h] || '(none)') + ' > ' + (want[h] || '(none)'));
    });
    if (!changes.length) return { unchanged: true };
    logUserChange_(user, name, 'Changed', changes.join('; '));
    SpreadsheetApp.flush();
    return { changes: changes };
  });
  if (out.message) return bad(out.message);
  return { ok: true, unchanged: !!out.unchanged, changes: out.changes || [] };
}

/* =====================================================================
 * Speed: read only the columns needed, and keep computed results
 * ===================================================================== */

/**
 * The Applications rows as arrays in HEADERS order, but only the named
 * columns are read (the others stay empty). Neighbouring columns are read
 * together, so a handful of calls replaces reading all 35 columns.
 */
function readRows_(sheet, names) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var idx = [];
  names.forEach(function (h) { var i = HEADERS.indexOf(h); if (i !== -1 && idx.indexOf(i) === -1) idx.push(i); });
  idx.sort(function (a, b) { return a - b; });
  var runs = [];
  idx.forEach(function (i) {
    var run = runs[runs.length - 1];
    if (run && i - run[1] <= 2) run[1] = i; else runs.push([i, i]);
  });
  var n = last - 1, rows = new Array(n);
  for (var r = 0; r < n; r++) rows[r] = new Array(HEADERS.length);
  runs.forEach(function (run) {
    var vals = sheet.getRange(2, run[0] + 1, n, run[1] - run[0] + 1).getValues();
    for (var r = 0; r < n; r++) {
      var src = vals[r], dst = rows[r];
      for (var c = 0; c < src.length; c++) dst[run[0] + c] = src[c];
    }
  });
  return rows;
}

// Computed results (Selection overview, dashboard) are kept in the script
// cache. Any change to the data gives a new data version, so a kept result
// is never out of date; CACHE_SECONDS only limits how long it is kept.
var CACHE_SECONDS = 30 * 60;

function dataVersion_() {
  return PropertiesService.getScriptProperties().getProperty('dataVersion') || '0';
}

/** Call after anything changes the data the screens show. */
function bumpData_() {
  try {
    PropertiesService.getScriptProperties().setProperty('dataVersion', String(Date.now()) + Math.floor(Math.random() * 1000));
  } catch (err) { console.error(err); }
}

/**
 * Call when the applications or the institutions change: they are then counted
 * again, once. Statuses, checks, contracts and uploads only need bumpData_.
 */
function bumpApps_() {
  try {
    PropertiesService.getScriptProperties().setProperty('appsVersion', String(Date.now()) + Math.floor(Math.random() * 1000));
  } catch (err) { console.error(err); }
  bumpData_();
}

/** Changes only when the applications or the institutions change. */
function appsKey_() {
  return [getSheet_().getLastRow(), ALLOCATIONS_VERSION, PropertiesService.getScriptProperties().getProperty('appsVersion') || '0'].join(':');
}

function cacheGet_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var head = cache.get(key);
    if (!head) return null;
    var count = Number(head);
    var text = '';
    for (var i = 0; i < count; i++) {
      var part = cache.get(key + ':' + i);
      if (part === null) return null;
      text += part;
    }
    return JSON.parse(text);
  } catch (err) { return null; }
}

function cachePut_(key, value, seconds) {
  seconds = seconds || CACHE_SECONDS;
  try {
    var cache = CacheService.getScriptCache();
    var text = JSON.stringify(value), size = 80000, count = Math.ceil(text.length / size) || 1;
    if (count > 20) return;
    for (var i = 0; i < count; i++) cache.put(key + ':' + i, text.slice(i * size, (i + 1) * size), seconds);
    cache.put(key, String(count), seconds);
  } catch (err) { console.error(err); }
}

/** Simple trigger: an edit made directly in the Sheet also refreshes the screens. */
function onEdit(e) {
  var tab = '';
  try { tab = e.range.getSheet().getName(); } catch (err) { /* not known: count again to be safe */ }
  if (!tab || tab === SHEET_NAME || tab === ALLOC_SHEET) bumpApps_(); else bumpData_();
}

/* =====================================================================
 * Sheet helpers
 * ===================================================================== */

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  var width = sheet.getLastColumn();
  var current = width ? sheet.getRange(1, 1, 1, width).getDisplayValues()[0].join('|') : '';
  if (current !== HEADERS.join('|')) {
    // New sheet, or a sheet from an earlier version: (re)write the heading row.
    // New columns are only ever added at the end, so existing rows stay valid.
    sheet.getRange(1, 1, 1, HEADERS.length)
      .setValues([HEADERS])
      .setFontWeight('bold')
      .setBackground('#0a6b3d')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  }
  return sheet;
}

/** Details of the application for this ID number, or null if there is none. */
function findApplication_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var idCol = HEADERS.indexOf('SouthAfricanID') + 1;
  var ids = sheet.getRange(2, idCol, lastRow - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).replace(/\D/g, '') === id) {
      var row = sheet.getRange(i + 2, 1, 1, HEADERS.length).getValues()[0];
      var get = function (h) { return row[HEADERS.indexOf(h)]; };
      var stamp = get('Timestamp');
      return {
        ref: String(get('Reference')),
        name: String(get('Name')),
        surname: String(get('Surname')),
        district: String(get('District')),
        // Rows saved before the Channel column existed were all online.
        channel: get('Channel') === 'Captured' ? 'Captured' : 'Online',
        capturedBy: String(get('Captured By') || ''),
        capturedDistrict: String(get('Captured By District') || ''),
        receivedAt: String(get('Received At') || ''),
        dateReceived: formatDay_(get('Date Received')),
        when: stamp instanceof Date ? formatWhen_(stamp) : String(stamp || '')
      };
    }
  }
  return null;
}

function nextNumber_(lastRow) {
  var props = PropertiesService.getScriptProperties();
  var counter = Math.max(Number(props.getProperty('counter')) || 0, lastRow - 1) + 1;
  props.setProperty('counter', String(counter));
  return counter;
}

/** For example EPWP-20261117-1432-000123: date, time (SA time) and running number. */
function makeReference_(date, number) {
  return REF_PREFIX + Utilities.formatDate(date, TIME_ZONE, 'yyyyMMdd-HHmm') + '-' + ('000000' + number).slice(-6);
}

function formatWhen_(date) {
  return Utilities.formatDate(date, TIME_ZONE, "d MMMM yyyy 'at' HH:mm");
}

/** "2026-11-14" (or a date cell) as "14 November 2026". */
function formatDay_(value) {
  if (value instanceof Date) return Utilities.formatDate(value, TIME_ZONE, 'd MMMM yyyy');
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return String(value || '');
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                'September', 'October', 'November', 'December'];
  return Number(m[3]) + ' ' + months[Number(m[2]) - 1] + ' ' + m[1];
}

function displayDistrict_(district) {
  return DISTRICT_NAMES[district] || district;
}

/** The application "District" value for a district name, or '' if it is not one. */
var DISTRICT_CODES_ = {};
function districtCode_(name) {
  var k = String(name || '');
  if (Object.prototype.hasOwnProperty.call(DISTRICT_CODES_, k)) return DISTRICT_CODES_[k];
  return (DISTRICT_CODES_[k] = districtCodeOf_(k));
}

function districtCodeOf_(name) {
  var n = String(name || '').trim().toLowerCase();
  for (var i = 0; i < DISTRICTS.length; i++) {
    if (DISTRICTS[i][0].toLowerCase() === n || DISTRICTS[i][1].toLowerCase() === n) return DISTRICTS[i][0];
  }
  return '';
}

/** May this staff member see (and capture) an applicant from this district? */
function canSee_(user, applicantDistrict) {
  if (user.provincial) return true;
  return !!user.districtCode && districtCode_(applicantDistrict) === user.districtCode;
}

/**
 * Applications this staff member may see, newest first, PAGE_SIZE at a time.
 * Filters: district (provincial users only), channel and a search text.
 */
function list_(data, user) {
  var f = filterApplications_(data, user, ['Timestamp', 'Gender', 'MunicipalWardNo', 'HighestSchoolLevel', 'Captured By',
    'Date Received', 'ID Document (link)', 'Proof of Results (link)']);
  var col = f.col, matches = f.matches, counts = f.counts, district = f.district;

  var offset = Math.max(0, Math.floor(Number(data.offset) || 0));
  var page = matches.slice(offset, offset + PAGE_SIZE).map(function (row) {
    var stamp = row[col.Timestamp];
    var link = function (h) { var v = String(row[col[h]] || ''); return /^https:\/\/drive\.google\.com\//.test(v) ? v : ''; };
    return {
      ref: String(row[col.Reference]),
      when: stamp instanceof Date ? Utilities.formatDate(stamp, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(stamp || ''),
      name: String(row[col.Name]),
      surname: String(row[col.Surname]),
      id: String(row[col.SouthAfricanID]),
      gender: String(row[col.Gender]),
      cell: String(row[col.CellphoneNumber]),
      district: displayDistrict_(String(row[col.District])),
      local: String(row[col.LocalMunicipality]),
      ward: wardOf_(row[col.MunicipalWardNo]),
      facility: String(row[col.NearestFacility]),
      qualification: String(row[col.HighestSchoolLevel]),
      channel: row[col.Channel] === 'Captured' ? 'Captured' : 'Online',
      capturedBy: String(row[col['Captured By']] || ''),
      dateReceived: formatDay_(row[col['Date Received']]),
      idDoc: link('ID Document (link)'),
      resultsDoc: link('Proof of Results (link)')
    };
  });

  return {
    ok: true,
    scope: scopeName_(user, district),
    counts: counts,
    places: f.places,
    total: matches.length,
    offset: offset,
    pageSize: PAGE_SIZE,
    rows: page
  };
}

function scopeName_(user, district) {
  return user.provincial ? (district ? displayDistrict_(district) : 'All districts') : user.district;
}

/**
 * Every application this staff member may download, with the same filters as
 * the list on screen, as rows of text ready for Excel. Each download is logged.
 */
function export_(data, user) {
  var f = filterApplications_(data, user);
  var col = f.col;
  var text = function (row, h) {
    var v = row[col[h]];
    if (v instanceof Date) return Utilities.formatDate(v, TIME_ZONE, h === 'Timestamp' ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
    if (h === 'Channel') return v === 'Captured' ? 'Captured' : 'Online';
    if (h === 'District') return displayDistrict_(String(v));
    v = String(v === undefined || v === null ? '' : v);
    // Undo the leading apostrophe that stops text being read as a formula.
    return v.charAt(0) === "'" ? v.slice(1) : v;
  };
  var rows = f.matches.map(function (row) {
    return EXPORT_COLUMNS.map(function (c) { return text(row, c[1]); });
  });
  var scope = scopeName_(user, f.district);
  logDownload_(user, scope, data, rows.length);
  return {
    ok: true,
    scope: scope,
    created: Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm'),
    headers: EXPORT_COLUMNS.map(function (c) { return c[0]; }),
    links: EXPORT_COLUMNS.map(function (c) { return /\(link\)$/.test(c[1]); }),
    rows: rows
  };
}

function logDownload_(user, scope, data, count) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(DOWNLOADS_SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(DOWNLOADS_SHEET);
      sheet.getRange(1, 1, 1, DOWNLOAD_HEADERS.length).setValues([DOWNLOAD_HEADERS])
        .setFontWeight('bold').setBackground('#0a6b3d').setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
    var filters = [];
    if (data.channel === 'Online' || data.channel === 'Captured') filters.push(data.channel + ' only');
    if (String(data.search || '').trim()) filters.push('search "' + String(data.search).trim().slice(0, 60) + '"');
    if (String(data.local || '').trim()) filters.push(String(data.local).trim());
    if (String(data.ward || '').trim()) filters.push('ward ' + String(data.ward).split('|').pop());
    sheet.appendRow([new Date(), user.username, safeCell_(user.name), safeCell_(user.district), safeCell_(scope),
      safeCell_(filters.join(', ') || 'none'), count]);
  } catch (err) {
    console.error(err);
  }
}

var AGE_BANDS = [[18, 24], [25, 29], [30, 34], [35, 39], [40, 45]];
var TOP_FACILITIES = 15;
var TOP_QUALIFICATIONS = 12;

/**
 * Counts for the dashboard: totals and breakdowns of the applications this
 * staff member may see. Provincial users can narrow it to a district, and
 * anyone can narrow it to a local municipality in their district. Only
 * counts are returned, never personal details.
 */
function stats_(data, user) {
  var key = 'stats:' + appsKey_() + ':' + (user.provincial ? 'P' : 'D:' + user.districtCode) + ':' +
    String(data.district || '') + ':' + String(data.local || '');
  var out = cacheGet_(key);
  if (!out) {
    out = computeStats_(data, user);
    cachePut_(key, out, SESSION_SECONDS);
  }
  return out;
}

function computeStats_(data, user) {
  var f = filterApplications_({ district: data.district }, user, ['Timestamp', 'DateOfBirth', 'Gender', 'DisabilityStatus',
    'HighestSchoolLevel', 'Date Received']);
  var col = f.col, district = f.district;
  var local = String(data.local || '').trim();
  if (!district || !UNITS[district] || !UNITS[district][local]) local = '';
  var rows = local ? f.matches.filter(function (r) { return String(r[col.LocalMunicipality]) === local; }) : f.matches;

  var zero = function (keys) { var o = {}; keys.forEach(function (k) { o[k] = 0; }); return o; };
  var add = function (o, k) { o[k] = (o[k] || 0) + 1; };
  var bandName = function (b) { return b[0] + ' to ' + b[1]; };
  var channel = zero(['Online', 'Captured']);
  var gender = zero(['Female', 'Male']);
  var disability = zero(['Yes', 'No']);
  var ages = zero(AGE_BANDS.map(bandName));
  var districts = district ? null : zero(DISTRICTS.map(function (d) { return d[0]; }));
  var locals = !district || local ? null : zero(Object.keys(UNITS[district] || {}));
  var facilities = {}, qualifications = {}, days = {};
  var now = new Date();
  var day = function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, TIME_ZONE, 'yyyy-MM-dd');
    var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || ''));
    return m ? m[1] : '';
  };

  rows.forEach(function (r) {
    var how = r[col.Channel] === 'Captured' ? 'Captured' : 'Online';
    add(channel, how);
    add(gender, String(r[col.Gender] || '').trim() || 'Not recorded');
    var dis = String(r[col.DisabilityStatus] || '').trim();
    add(disability, dis === 'Yes' || dis === 'No' ? dis : 'Not recorded');

    var dob = day(r[col.DateOfBirth]) || idBirthDate_(String(r[col.SouthAfricanID]).replace(/\D/g, ''));
    var band = 'Not recorded';
    if (dob) {
      var age = ageOn_(dob, now);
      band = 'Other ages';
      AGE_BANDS.forEach(function (b) { if (age >= b[0] && age <= b[1]) band = bandName(b); });
    }
    add(ages, band);

    if (districts) add(districts, String(r[col.District] || '') || 'Not recorded');
    if (locals) add(locals, String(r[col.LocalMunicipality] || '') || 'Not recorded');
    add(facilities, String(r[col.NearestFacility] || '').trim() || 'Not recorded');
    add(qualifications, String(r[col.HighestSchoolLevel] || '').trim() || 'Not recorded');

    // Paper applications count on the day they were handed in, online ones on the day they arrived.
    var when = (how === 'Captured' && day(r[col['Date Received']])) || day(r[col.Timestamp]);
    if (when) add(days, when);
  });

  var list = function (o, sort, top, label) {
    var items = Object.keys(o).map(function (k) { return [label ? label(k) : k, o[k]]; });
    if (sort) items.sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
    if (top && items.length > top) {
      var rest = items.slice(top).reduce(function (s, it) { return s + it[1]; }, 0);
      items = items.slice(0, top).concat([['All others (' + (items.length - top) + ')', rest]]);
    }
    return items;
  };
  var scope = scopeName_(user, district) + (local ? ' - ' + local : '');
  return {
    ok: true,
    scope: scope,
    district: district,
    local: local,
    generated: Utilities.formatDate(now, TIME_ZONE, "d MMMM yyyy 'at' HH:mm"),
    total: rows.length,
    channel: list(channel),
    gender: list(gender),
    disability: list(disability),
    ages: list(ages),
    districts: districts ? list(districts, true, 0, displayDistrict_) : null,
    locals: locals ? list(locals, true) : null,
    facilities: list(facilities, true, TOP_FACILITIES),
    qualifications: list(qualifications, true, TOP_QUALIFICATIONS),
    days: Object.keys(days).sort().map(function (k) { return [k, days[k]]; })
  };
}

/* =====================================================================
 * Selection: posts per institution, and HR's choice of candidates
 *
 * Kept apart from the Applications tab (the master list), which is never
 * changed here:
 *   - "Allocations": the posts per institution. Filled from ALLOCATIONS the
 *     first time it is needed; after that the tab is used, so posts can be
 *     corrected there. When ALLOCATIONS_VERSION changes (a new allocation
 *     list in this code), the tab is replaced; the old one is kept, renamed.
 *     An institution that was not on the application form can take the
 *     applicants of a nearby facility (last column).
 *   - "Selections": one row per applicant HR has given a status to.
 *   - "Selection History": every change, with who made it, when and why.
 *   - "Document Checks": whether HR has verified each applicant's ID document
 *     and proof of results (from the upload for online applicants, from the
 *     paper file at the HR office for paper applicants). Nobody can be
 *     Selected until both are Verified.
 *   - "Contracts": for each Selected applicant, how far the contract of
 *     employment has got (Contract sent, Contract signed, Appointed).
 *   - "Employee Documents": every file uploaded for a Selected candidate (signed
 *     contract, supporting documents such as proof of bank account, attendance
 *     registers), with a link, who uploaded it and when. Only users with
 *     "Upload access" or "Selection access" can upload and open them.
 *   - "Target Reasons": why an institution does not meet a national target,
 *     given by HR (required when a selection makes a target unreachable).
 *   - "Reserved Posts": posts not given to an institution yet, kept for
 *     further allocation (filled from RESERVED_POSTS the first time). They
 *     are shown apart from the institutions; with them the total is TOTAL_POSTS.
 * Everyone signed in can see the selection screens for their own district
 * (provincial users: all districts). Only users with "Selection access" = Yes
 * in the Users tab can change a status.
 * ===================================================================== */

var ALLOC_SHEET = 'Allocations';
var RESERVED_SHEET = 'Reserved Posts';
var RESERVED_HEADERS = ['District', 'Posts', 'Duplicate line removed from the allocation list', 'Same hospital as', 'Reason',
  'Allocated to (institution)', 'Allocated on'];
var ALLOC_HEADERS = ['District', 'Institution', 'Posts', 'Applications come from (facility on the form)', 'Local municipality',
  'Also takes applications from (nearby facility)', 'Note'];
var SEL_SHEET = 'Selections';
// The applicant's phone numbers come last (added later), so the earlier columns keep their place.
var SEL_HEADERS = ['Reference', 'Applicant', 'ID number', 'District', 'Institution', 'Status', 'Reason', 'Updated by', 'Updated on',
  'Cellphone', 'Alternative number'];
var SEL_LOG_SHEET = 'Selection History';
var SEL_LOG_HEADERS = ['Timestamp', 'Reference', 'Applicant', 'Institution', 'From', 'To', 'Reason', 'By'];
var SEL_STATUSES = ['Shortlisted', 'Selected', 'Reserve', 'Not suitable', 'Withdrawn'];
// An applicant can only hold one of these at a time, at one institution.
var SEL_ACTIVE = { Shortlisted: 1, Selected: 1, Reserve: 1 };
var SEL_NEEDS_REASON = { 'Not suitable': 1, 'Withdrawn': 1 };
var SEL_ORDER = { Shortlisted: 0, Selected: 1, Reserve: 2, '': 3, 'Not suitable': 4, Withdrawn: 5 };
var YOUTH_MAX_AGE = 35;
// EPWP national targets, in percent: youth (18 to 35), women, persons with disabilities.
var TARGETS = { youth: 60, women: 55, pwd: 2 };
var TARGET_NAMES = { youth: 'Youth', women: 'Women', pwd: 'Persons with disabilities' };
// Why an institution does not meet a target (for the audit trail), one row per institution and target.
var TREASON_SHEET = 'Target Reasons';
var TREASON_HEADERS = ['District', 'Institution', 'Target', 'Reason', 'Given by', 'Given on'];
var DOC_SHEET = 'Document Checks';
var DOC_HEADERS = ['Reference', 'Applicant', 'ID number', 'How applied', 'ID document', 'Proof of results', 'Note',
  'Checked by', 'Checked on'];
var DOC_VALUES = ['Verified', 'Missing'];
// After selection: the contract of employment, step by step, for each Selected applicant.
var CONTRACT_SHEET = 'Contracts';
var CONTRACT_HEADERS = ['Reference', 'Applicant', 'ID number', 'District', 'Institution', 'Stage', 'Updated by', 'Updated on'];
var CONTRACT_STAGES = ['Contract sent', 'Contract signed', 'Appointed'];
// Documents of the employees, uploaded by the Department and downloaded by Coega from Drive.
var EMP_ROOT = 'EPWP Employee Documents';
var EMP_FOLDERS = { contract: '1. Signed Contracts', supporting: '2. Supporting Documents', register: '3. Attendance Registers' };
var EMP_FILE_LABELS = { contract: 'Signed-Contract', supporting: 'Supporting', register: 'Attendance-Register' };
var EMP_SUPPORTING = ['Bank account confirmation', 'Bank statement', 'Other document'];
var EMP_SHEET = 'Employee Documents';
var EMP_HEADERS = ['Reference', 'Applicant', 'ID number', 'District', 'Institution', 'Folder', 'Document or month', 'File name',
  'File (link)', 'Uploaded by', 'Uploaded on'];
var EMP_MAX_BYTES = 10 * 1024 * 1024;   // scanned contracts have many pages

function headedSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#0a6b3d').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, headers.length).setNumberFormat('@');
  }
  return sheet;
}

/**
 * Makes sure the Allocations and Reserved Posts tabs hold the lists in this
 * version of the code. A newer list replaces them; the old tabs are kept,
 * renamed "(replaced <date>)". Call this before taking the script lock.
 */
function ensureAllocationTabs_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var current = function () {
    return props.getProperty('allocationsVersion') === ALLOCATIONS_VERSION && ss.getSheetByName(ALLOC_SHEET);
  };
  if (current()) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (current()) return;
    var stamp = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH.mm');
    [ALLOC_SHEET, RESERVED_SHEET].forEach(function (name) {
      var old = ss.getSheetByName(name);
      if (old) old.setName(name + ' (replaced ' + stamp + ')');
    });
    var sheet = headedSheet_(ALLOC_SHEET, ALLOC_HEADERS);
    sheet.getRange(2, 3, sheet.getMaxRows() - 1, 1).setNumberFormat('0');
    var seed = ALLOCATIONS.map(function (a) { return [displayDistrict_(a[0]), a[1], a[2], a[3], a[4], a[5] || '', a[6] || '']; });
    sheet.getRange(2, 1, seed.length, ALLOC_HEADERS.length).setValues(seed);
    var res = headedSheet_(RESERVED_SHEET, RESERVED_HEADERS);
    res.getRange(2, 2, res.getMaxRows() - 1, 1).setNumberFormat('0');
    if (RESERVED_POSTS.length) {
      res.getRange(2, 1, RESERVED_POSTS.length, RESERVED_HEADERS.length).setValues(RESERVED_POSTS.map(function (r) {
        return [displayDistrict_(r[0]), r[1], r[2], r[3], r[4], r[5], r[6]];
      }));
    }
    SpreadsheetApp.flush();
    props.setProperty('allocationsVersion', ALLOCATIONS_VERSION);
    bumpApps_();
  } finally {
    lock.releaseLock();
  }
}

/** The institutions with their posts, from the Allocations tab. */
function allocations_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ALLOC_SHEET);
  var last = sheet ? sheet.getLastRow() : 0;
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, ALLOC_HEADERS.length).getValues();
  var list = [], seen = {};
  rows.forEach(function (r) {
    var district = districtCode_(r[0]) || districtFromText_(r[0]);
    var name = String(r[1] || '').replace(/\s+/g, ' ').trim();
    if (!district || !name) return;
    var id = district + '|' + name;
    if (seen[id]) return;
    seen[id] = 1;
    var facility = String(r[3] || '').trim();
    var takesFrom = String(r[5] || '').trim();
    list.push({
      id: id, district: district, name: name, posts: Math.max(0, Math.floor(Number(r[2]) || 0)),
      facility: facility, local: String(r[4] || '').trim(), takesFrom: takesFrom, note: String(r[6] || '').trim(),
      keys: [facilityKey_(name)].concat(facility ? [facilityKey_(facility)] : []),
      fromKey: takesFrom ? facilityKey_(takesFrom) : ''
    });
  });
  return list;
}

/**
 * Which institutions an applicant belongs to, from the facility they chose:
 * the institution of that facility itself (own), and any institution that
 * also takes applications from it (borrowers). all() gives both, own first.
 */
function institutionMatcher_(allocs) {
  var byKey = {}, byFrom = {};
  allocs.forEach(function (a) {
    a.keys.forEach(function (k) { if (k) (byKey[k] = byKey[k] || []).push(a); });
    if (a.fromKey) (byFrom[a.fromKey] = byFrom[a.fromKey] || []).push(a);
  });
  var own = function (facility, applicantDistrict) {
    var hits = byKey[facilityKey_(facility)];
    if (!hits) return null;
    var code = districtCode_(applicantDistrict);
    for (var i = 0; i < hits.length; i++) if (hits[i].district === code) return hits[i];
    return hits[0];
  };
  var memo = {};
  return {
    own: own,
    all: function (facility, applicantDistrict) {
      var mk = String(facility) + '|' + String(applicantDistrict);
      if (memo[mk]) return memo[mk];
      var first = own(facility, applicantDistrict);
      var list = first ? [first] : [];
      (byFrom[facilityKey_(facility)] || []).forEach(function (a) { if (list.indexOf(a) === -1) list.push(a); });
      return (memo[mk] = list);
    }
  };
}

/**
 * An institution on the application form that also draws applicants from a
 * nearby facility (to make up its numbers): is this applicant one of those,
 * rather than someone who chose the institution itself? Direct applicants get
 * preference over drawn ones.
 */
function drawnFor_(inst, facility) {
  return !!(inst.facility && inst.fromKey && inst.keys.indexOf(facilityKey_(facility)) === -1);
}

/** The other institutions that share applicants with this one (by name). */
function sharesWith_(inst, allocs) {
  var names = [];
  allocs.forEach(function (a) {
    if (a.id === inst.id) return;
    var same = (inst.fromKey && (a.keys.indexOf(inst.fromKey) !== -1 || a.fromKey === inst.fromKey)) ||
      (a.fromKey && inst.keys.indexOf(a.fromKey) !== -1);
    if (same) names.push(a.name);
  });
  return names;
}

/**
 * Posts kept back for further allocation (for example from duplicate lines
 * removed from the allocation list), from the Reserved Posts tab. A line
 * stops counting as reserved once "Allocated to" is filled in; the posts must
 * then also be added to that institution in the Allocations tab.
 */
function reservedPosts_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(RESERVED_SHEET);
  var last = sheet ? sheet.getLastRow() : 0;
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, RESERVED_HEADERS.length).getValues();
  return rows.filter(function (r) { return Number(r[1]) > 0; }).map(function (r) {
    var on = r[6];
    return {
      district: districtCode_(r[0]) || districtFromText_(r[0]),
      posts: Math.floor(Number(r[1])),
      removed: String(r[2] || ''), sameAs: String(r[3] || ''), reason: String(r[4] || ''),
      allocatedTo: String(r[5] || '').trim(),
      allocatedOn: on instanceof Date ? Utilities.formatDate(on, TIME_ZONE, 'yyyy-MM-dd') : String(on || '')
    };
  });
}

/** The document checks HR has recorded, by reference number. */
function documentChecks_() {
  var sheet = headedSheet_(DOC_SHEET, DOC_HEADERS);
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, DOC_HEADERS.length).getValues();
  var map = {};
  rows.forEach(function (r, i) {
    var ref = String(r[0]).trim();
    if (!ref) return;
    var on = r[8];
    map[ref] = {
      row: i + 2, id: String(r[4] || '').trim(), results: String(r[5] || '').trim(), note: String(r[6] || ''),
      by: String(r[7] || ''),
      on: on instanceof Date ? Utilities.formatDate(on, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(on || '')
    };
  });
  return map;
}

function docsVerified_(d) {
  return !!d && d.id === 'Verified' && d.results === 'Verified';
}

/** Reasons for targets not met, as { institutionId: { youth: {...}, women: {...}, pwd: {...} } }. */
function targetReasons_() {
  var sheet = headedSheet_(TREASON_SHEET, TREASON_HEADERS);
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, TREASON_HEADERS.length).getValues();
  var map = {};
  rows.forEach(function (r, i) {
    var key = null;
    Object.keys(TARGET_NAMES).forEach(function (k) { if (TARGET_NAMES[k] === String(r[2]).trim()) key = k; });
    if (!key) return;
    var id = (districtCode_(r[0]) || districtFromText_(r[0])) + '|' + String(r[1]).trim();
    var on = r[5];
    (map[id] = map[id] || {})[key] = {
      row: i + 2, reason: String(r[3] || ''), by: String(r[4] || ''),
      on: on instanceof Date ? Utilities.formatDate(on, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(on || '')
    };
  });
  return map;
}

/** Saves (or clears, with an empty reason) the reason a target is not met. Call with the script lock held. */
function saveTargetReason_(inst, key, reason, user, current) {
  var now = new Date();
  var by = user.name + ' (' + user.username + ')';
  var sheet = headedSheet_(TREASON_SHEET, TREASON_HEADERS);
  var target = current ? current.row : sheet.getLastRow() + 1;
  sheet.getRange(target, 1, 1, TREASON_HEADERS.length - 1).setNumberFormat('@');
  sheet.getRange(target, TREASON_HEADERS.length).setNumberFormat('yyyy-mm-dd hh:mm');
  sheet.getRange(target, 1, 1, TREASON_HEADERS.length).setValues([[displayDistrict_(inst.district), safeCell_(inst.name),
    TARGET_NAMES[key], safeCell_(reason), safeCell_(by), now]]);
  var log = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS);
  var logRow = log.getLastRow() + 1;
  log.getRange(logRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  log.getRange(logRow, 1, 1, SEL_LOG_HEADERS.length).setValues([[now, '', '', safeCell_(inst.name),
    'Target reason (' + TARGET_NAMES[key] + '): ' + (current && current.reason ? current.reason : 'none'),
    'Target reason (' + TARGET_NAMES[key] + '): ' + (reason || 'cleared'), safeCell_(reason), safeCell_(by)]]);
  return { reason: reason, by: by, on: Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm') };
}

function publicReasons_(r) {
  var out = {};
  Object.keys(r || {}).forEach(function (k) {
    if (r[k].reason) out[k] = { reason: r[k].reason, by: r[k].by, on: r[k].on };
  });
  return out;
}

/** HR records why an institution does not meet a national target. */
function targetReason_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  if (!user.canSelect) {
    return { ok: false, error: 'forbidden', message: 'You can look at the selection lists, but not change them. Ask the administrator for selection access.' };
  }
  var key = String(data.target || '');
  if (!TARGET_NAMES[key]) return bad('Choose a target.');
  var reason = String(data.reason || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  ensureAllocationTabs_();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) {
    return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
  }
  try {
    var inst = null;
    allocations_().forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
    if (!inst || !canSee_(user, inst.district)) return bad('That institution was not found. Refresh the page and try again.');
    var current = (targetReasons_()[inst.id] || {})[key] || null;
    if ((current ? current.reason : '') === reason) return { ok: true, unchanged: true };
    var saved = saveTargetReason_(inst, key, reason, user, current);
    SpreadsheetApp.flush();
    bumpData_();
    return { ok: true, target: key, saved: saved };
  } finally {
    lock.releaseLock();
  }
}

/**
 * The Selections tab, with any headings added in a later version (the phone
 * numbers) written at the end of a tab made by an earlier one.
 */
function selectionsSheet_() {
  var sheet = headedSheet_(SEL_SHEET, SEL_HEADERS);
  var width = sheet.getLastColumn();
  if (width < SEL_HEADERS.length) {
    sheet.getRange(1, width + 1, 1, SEL_HEADERS.length - width).setValues([SEL_HEADERS.slice(width)])
      .setFontWeight('bold').setBackground('#0a6b3d').setFontColor('#ffffff');
    sheet.getRange(2, width + 1, Math.max(1, sheet.getMaxRows() - 1), SEL_HEADERS.length - width).setNumberFormat('@');
  }
  return sheet;
}

/** A phone number as text with its leading 0 (Sheets may have turned it into a number). */
function phoneText_(v) {
  var t = String(v === undefined || v === null ? '' : v).replace(/^'/, '').trim();
  if (!t) return '';
  var p = importPhone_(v);
  return p.ok ? p.number : t;
}

/** The current status of everyone HR has looked at, by reference number. */
function selections_() {
  var sheet = selectionsSheet_();
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, SEL_HEADERS.length).getValues();
  var map = {};
  rows.forEach(function (r, i) {
    var ref = String(r[0]).trim();
    if (!ref) return;
    var on = r[8];
    map[ref] = {
      row: i + 2,
      institution: districtCode_(r[3]) + '|' + String(r[4]),
      institutionName: String(r[4]),
      status: String(r[5] || '').trim(),
      applicant: String(r[1] || '').replace(/^'/, ''), idNumber: String(r[2] || '').replace(/^'/, ''),
      cell: phoneText_(r[9]), alt: phoneText_(r[10]),
      reason: String(r[6] || ''),
      by: String(r[7] || ''),
      on: on instanceof Date ? Utilities.formatDate(on, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(on || '')
    };
  });
  return map;
}

function applicantDob_(row, col) {
  var dob = row[col.DateOfBirth];
  dob = dob instanceof Date ? Utilities.formatDate(dob, TIME_ZONE, 'yyyy-MM-dd') : String(dob || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) dob = idBirthDate_(String(row[col.SouthAfricanID]).replace(/\D/g, ''));
  return dob || '';
}

function applicantAge_(row, col, now) {
  var dob = applicantDob_(row, col);
  return dob ? ageOn_(dob, now) : null;
}

/** Is this applicant youth (18 to 35), a woman, a person with a disability? */
function targetGroups_(row, col, now) {
  var age = applicantAge_(row, col, now);
  return {
    youth: age !== null && age <= YOUTH_MAX_AGE,
    women: row[col.Gender] === 'Female',
    pwd: row[col.DisabilityStatus] === 'Yes'
  };
}

function addGroups_(t, g) {
  t.n++;
  if (g.youth) t.youth++;
  if (g.women) t.women++;
  if (g.pwd) t.pwd++;
}

function emptyGroups_() { return { n: 0, youth: 0, women: 0, pwd: 0 }; }

function selectionScope_(data, user) {
  return user.provincial ? districtCode_(data.district) : user.districtCode;
}

/**
 * The institutions in the user's scope, with their posts, how many applied
 * for each, and how far selection has got. Also the facilities applicants
 * chose that have no posts.
 */
function institutions_(data, user) {
  ensureAllocationTabs_();
  var district = selectionScope_(data, user);
  var key = 'inst6:' + dataVersion_() + ':' + ALLOCATIONS_VERSION + ':' + (user.provincial ? 'P' : 'D:' + user.districtCode) +
    ':' + (district || 'all');
  var out = cacheGet_(key);
  if (!out) {
    out = computeInstitutions_(district, user);
    cachePut_(key, out);
  }
  out.canSelect = !!user.canSelect;
  return out;
}

/* ---------- the application figures, counted once ----------
 * Applications are closed, so they are not counted again every time somebody
 * changes a status. The figures are kept in a hidden tab and only worked out
 * again when an application or institution is added or changed (appsKey_).
 */
var FIGURES_SHEET = 'Application Figures';
var FIGURES_VERSION = 'f1';
var FIGURES_CHUNK = 40000;   // a cell holds at most 50 000 characters

function emptyScope_() {
  return { total: 0, groups: emptyGroups_(), byDistrict: {}, channel: { online: 0, captured: 0 }, others: [] };
}

function applicationFigures_(allocs) {
  var key = FIGURES_VERSION + ':' + appsKey_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(FIGURES_SHEET);
  var data = null;
  if (sheet && sheet.getLastRow() > 1) {
    try {
      var head = sheet.getRange(1, 1, 1, 3).getDisplayValues()[0];
      if (head[0] === key) {
        var text = sheet.getRange(2, 1, Number(head[1]), 1).getValues().map(function (r) { return String(r[0]).slice(1); }).join('');
        if (text.length === Number(head[2])) data = JSON.parse(text);
      }
    } catch (err) { console.error(err); }
  }
  if (!data) {
    data = countApplications_(allocs);
    try {
      if (!sheet) { sheet = ss.insertSheet(FIGURES_SHEET); sheet.hideSheet(); }
      var json = JSON.stringify(data), rows = [];
      for (var i = 0; i < json.length; i += FIGURES_CHUNK) rows.push(['|' + json.slice(i, i + FIGURES_CHUNK), '', '']);
      rows.unshift([key, String(rows.length), String(json.length)]);
      if (sheet.getMaxRows() < rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
      sheet.getRange(1, 1, rows.length, 3).setNumberFormat('@').setValues(rows);   // in one go, so never half written
    } catch (err) { console.error(err); }   // not kept: counted again next time
  }
  var people = null;
  /** One applicant: how they applied and their target groups (youth: by their age now). */
  data.person = function (ref, now) {
    if (!people) {
      people = {};
      data.people.split('\n').forEach(function (l) { var p = l.split(','); people[p[0]] = p; });
    }
    var p = people[ref];
    if (!p) return null;
    var flags = Number(p[2]);
    return { paper: !!(flags & 4), groups: { youth: !!p[1] && ageOn_(p[1], now) <= YOUTH_MAX_AGE, women: !!(flags & 1), pwd: !!(flags & 2) } };
  };
  return data;
}

/** Counts every application: per institution, per district and for all districts. */
function countApplications_(allocs) {
  var match = institutionMatcher_(allocs);
  var values = readRows_(getSheet_(), ['Reference', 'SouthAfricanID', 'DateOfBirth', 'Gender', 'DisabilityStatus',
    'District', 'NearestFacility', 'Channel']);
  var col = {};
  HEADERS.forEach(function (h, i) { col[h] = i; });
  var now = new Date();
  var inst = {}, scopes = {}, people = [];
  values.forEach(function (row) {
    var targets = match.all(row[col.NearestFacility], row[col.District]);
    var dob = applicantDob_(row, col);
    var g = targetGroups_(row, col, now);
    var paper = row[col.Channel] === 'Captured';
    people.push([String(row[col.Reference]), dob, (g.women ? 1 : 0) + (g.pwd ? 2 : 0) + (paper ? 4 : 0)].join(','));
    var code = districtCode_(row[col.District]);
    var within = { all: 1 };
    targets.forEach(function (a) {
      within[a.district] = 1;
      var st = inst[a.id] = inst[a.id] || { applications: 0, drawn: 0, online: 0, captured: 0, women: 0, youth: 0, disabled: 0 };
      st.applications++;
      if (drawnFor_(a, row[col.NearestFacility])) st.drawn++;
      if (paper) st.captured++; else st.online++;
      if (g.women) st.women++;
      if (g.pwd) st.disabled++;
      if (g.youth) st.youth++;
    });
    if (!targets.length && code) within[code] = 1;
    Object.keys(within).forEach(function (k) {
      var sc = scopes[k] = scopes[k] || emptyScope_();
      sc.total++;
      addGroups_(sc.groups, g);
      if (paper) sc.channel.captured++; else sc.channel.online++;
      var dn = displayDistrict_(code) || 'Not recorded';
      addGroups_(sc.byDistrict[dn] = sc.byDistrict[dn] || emptyGroups_(), g);
      if (targets.length) return;
      var name = String(row[col.NearestFacility] || '').trim() || 'Not recorded';
      var at = (sc.index = sc.index || {}), ok = code + '|' + name;
      if (!at[ok]) sc.others.push(at[ok] = { district: displayDistrict_(code), facility: name, applications: 0, online: 0, captured: 0 });
      at[ok].applications++;
      if (paper) at[ok].captured++; else at[ok].online++;
    });
  });
  Object.keys(scopes).forEach(function (k) {
    delete scopes[k].index;
    scopes[k].others.sort(function (x, y) { return y.applications - x.applications; });
  });
  return { on: Utilities.formatDate(now, TIME_ZONE, "d MMMM yyyy 'at' HH:mm"), inst: inst, scopes: scopes, people: people.join('\n') };
}

function computeInstitutions_(district, user) {
  var allocs = allocations_();
  var inScope = function (code) { return canSee_(user, code) && (!district || code === district); };
  var stats = {};
  allocs.forEach(function (a) {
    if (!inScope(a.district)) return;
    stats[a.id] = { applications: 0, drawn: 0, online: 0, captured: 0, women: 0, youth: 0, disabled: 0, Shortlisted: 0, Selected: 0, Reserve: 0,
      'Not suitable': 0, Withdrawn: 0, active: 0, verified: 0, activeOnline: 0, activeCaptured: 0, contracts: {},
      received: { contract: 0, toAppoint: 0, supporting: 0, bank: 0, register: 0, months: {}, by: {} },
      groups: { Shortlisted: emptyGroups_(), Selected: emptyGroups_(), Reserve: emptyGroups_() } };
  });
  var sel = selections_();
  var docs = documentChecks_();
  var contracts = contracts_();
  var files = employeeFiles_();
  var reasons = targetReasons_();
  var now = new Date();
  var figures = applicationFigures_(allocs);
  Object.keys(stats).forEach(function (id) { Object.assign(stats[id], figures.inst[id] || {}); });
  var f = figures.scopes[district || 'all'] || emptyScope_();

  Object.keys(sel).forEach(function (ref) {
    var s = sel[ref], st = stats[s.institution];
    if (!st || st[s.status] === undefined) return;
    st[s.status]++;
    var stage = contractStage_(contracts[ref], s);
    if (stage) st.contracts[stage] = (st.contracts[stage] || 0) + 1;
    if (s.status === 'Selected' && files[ref]) {
      var got = received_(files[ref]), rc = st.received;
      if (got.contract) { rc.contract++; if (stage !== 'Appointed') rc.toAppoint++; }
      if (got.supporting.length) rc.supporting++;
      if (got.bank) rc.bank++;
      if (got.register.length) rc.register++;
      got.register.forEach(function (m) { rc.months[m] = (rc.months[m] || 0) + 1; });
      files[ref].forEach(function (f) {
        var u = rc.by[f.by] = rc.by[f.by] || { contract: 0, supporting: 0, register: 0 };
        u[f.kind]++;
      });
    }
    if (SEL_ACTIVE[s.status]) {
      st.active++;
      var who = figures.person(ref, now);
      if (who) { if (who.paper) st.activeCaptured++; else st.activeOnline++; }
      if (docsVerified_(docs[ref])) st.verified++;
      if (who) addGroups_(st.groups[s.status], who.groups);
    }
  });

  var list = allocs.filter(function (a) { return stats[a.id]; }).map(function (a) {
    var st = stats[a.id];
    return {
      id: a.id, district: displayDistrict_(a.district), name: a.name, local: a.local, posts: a.posts,
      onForm: !!a.facility, takesFrom: a.takesFrom, note: a.note, sharesWith: sharesWith_(a, allocs), applications: st.applications,
      drawn: st.drawn, direct: st.applications - st.drawn,
      online: st.online, captured: st.captured, activeOnline: st.activeOnline, activeCaptured: st.activeCaptured,
      women: st.women, youth: st.youth, disabled: st.disabled,
      shortlisted: st.Shortlisted, selected: st.Selected, reserve: st.Reserve, notSuitable: st['Not suitable'],
      withdrawn: st.Withdrawn, open: Math.max(0, a.posts - st.Selected), active: st.active, verified: st.verified,
      groups: st.groups, reasons: publicReasons_(reasons[a.id]), contracts: st.contracts,
      received: st.received
    };
  });
  list.sort(function (x, y) { return x.district < y.district ? -1 : x.district > y.district ? 1 : x.name < y.name ? -1 : 1; });
  return {
    ok: true,
    scope: scopeName_(user, district),
    canSelect: !!user.canSelect,
    generated: Utilities.formatDate(now, TIME_ZONE, "d MMMM yyyy 'at' HH:mm"),
    institutions: list,
    others: f.others,
    applicationsTotal: f.total,
    applicationsCounted: figures.on,
    targets: TARGETS,
    applicationGroups: f.groups,
    applicationGroupsByDistrict: f.byDistrict,
    applicationChannels: f.channel,
    reserved: reservedPosts_().filter(function (r) { return inScope(r.district) && !r.allocatedTo; }).map(function (r) {
      return { district: displayDistrict_(r.district), posts: r.posts, removed: r.removed, sameAs: r.sameAs, reason: r.reason,
        allocatedTo: r.allocatedTo, allocatedOn: r.allocatedOn };
    }),
    totalPosts: district ? null : TOTAL_POSTS,
    statuses: SEL_STATUSES,
    contractStages: CONTRACT_STAGES
  };
}

/**
 * The applicants for one institution: those who chose it on the form, or
 * (with from = "district") everyone living in its district. With their
 * selection status, best first, PAGE_SIZE at a time (or all, for Excel).
 */
function pool_(data, user) {
  ensureAllocationTabs_();
  var allocs = allocations_();
  var inst = null;
  allocs.forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
  if (!inst || !canSee_(user, inst.district)) {
    return { ok: false, error: 'invalid', message: 'That institution was not found. Refresh the page and try again.' };
  }
  var fromDistrict = data.from === 'district';
  // "direct": only those who chose this institution; "drawn": only those drawn from the nearby facility.
  var source = { direct: 1, drawn: 1 }[data.from] && inst.facility && inst.fromKey ? String(data.from) : '';
  var match = institutionMatcher_(allocs);
  var sel = selections_();
  var docs = documentChecks_();
  var contracts = contracts_();
  var files = employeeFiles_();
  var statusFilter = String(data.status || '');
  var docsFilter = String(data.docs || '');
  var groupFilter = { youth: 1, older: 1, women: 1, men: 1, pwd: 1 }[data.group] ? String(data.group) : '';
  var place = placeFilter_(data);
  var words = String(data.search || '').toLowerCase().replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(String);
  // Filters in the column headings: how applied, ID and cellphone (part of the
  // number), part of the home address, the facility applied for and the qualification.
  var channelFilter = { Online: 1, Captured: 1 }[data.channel] ? String(data.channel) : '';
  var digits = function (v) { return String(v === undefined || v === null ? '' : v).replace(/\D/g, ''); };
  var idFilter = digits(data.idText), cellFilter = digits(data.cellText);
  if (/^\s*\+\s*27/.test(String(data.cellText || ''))) cellFilter = cellFilter.slice(2);   // +27 82 ... is 082 ...
  else if (cellFilter.charAt(0) === '0') cellFilter = cellFilter.slice(1);
  var facilityFilter = String(data.facility || '');
  var qualFilter = String(data.qual || '');
  // Home address: any part of it, ignoring case and extra spaces ("ngcobo", "zone 3").
  var squash = function (v) { return String(v === undefined || v === null ? '' : v).toLowerCase().replace(/\s+/g, ' ').trim(); };
  var addrFilter = squash(data.addrText);
  var facilities = {}, quals = {};
  var tally = function (o, k) { o[k] = (o[k] || 0) + 1; };

  var values = readRows_(getSheet_(), ['Reference', 'Name', 'Surname', 'SouthAfricanID', 'DateOfBirth', 'Gender',
    'DisabilityStatus', 'CurrentAddress', 'CellphoneNumber', 'AlternativeNumber', 'District', 'LocalMunicipality', 'NearestFacility', 'MunicipalWardNo',
    'HighestSchoolLevel', 'ID Document (link)', 'Proof of Results (link)', 'Channel', 'Date Received', 'Received At',
    'Paper Documents']);
  var col = {};
  HEADERS.forEach(function (h, i) { col[h] = i; });
  var now = new Date();
  var counts = { all: 0 };
  var rows = [];
  values.forEach(function (row) {
    var ref = String(row[col.Reference]);
    var s = sel[ref] || null;
    if (data.decided) {
      if (!(s && s.status && s.institution === inst.id)) return;
    } else {
      var here = match.all(row[col.NearestFacility], row[col.District]).indexOf(inst) !== -1;
      if (fromDistrict ? districtCode_(row[col.District]) !== inst.district : !here) return;
      if (source && (source === 'drawn') !== drawnFor_(inst, row[col.NearestFacility])) return;
    }
    var drawn = drawnFor_(inst, row[col.NearestFacility]);
    if (drawn) counts.drawn = (counts.drawn || 0) + 1; else counts.direct = (counts.direct || 0) + 1;
    var status = s ? s.status : '';
    var elsewhere = !!(s && status && s.institution !== inst.id);
    counts.all++;
    var key = elsewhere ? 'elsewhere' : (status || 'none');
    counts[key] = (counts[key] || 0) + 1;
    if (elsewhere) {
      // For the summary: "3 already selected and 5 shortlisted at Cofimvaba Hosp".
      var at = (counts.elsewhereAt = counts.elsewhereAt || {});
      var byInst = (at[s.institutionName] = at[s.institutionName] || {});
      byInst[status] = (byInst[status] || 0) + 1;
    }
    place.count(row, col);
    var fac = String(row[col.NearestFacility] || '').trim() || 'Not recorded';
    var qual = String(row[col.HighestSchoolLevel] || '').trim() || 'Not recorded';
    tally(facilities, fac);
    tally(quals, qual);
    if (!place.keep(row, col)) return;
    if (statusFilter && statusFilter !== key) return;
    if (groupFilter) {
      var g = targetGroups_(row, col, now);
      var inGroup = groupFilter === 'men' ? row[col.Gender] === 'Male'
        : groupFilter === 'older' ? applicantAge_(row, col, now) !== null && !g.youth
        : g[groupFilter];
      if (!inGroup) return;
    }
    if (channelFilter && (row[col.Channel] === 'Captured' ? 'Captured' : 'Online') !== channelFilter) return;
    if (idFilter && digits(row[col.SouthAfricanID]).indexOf(idFilter) === -1) return;
    if (cellFilter && digits(row[col.CellphoneNumber]).indexOf(cellFilter) === -1) return;
    if (addrFilter && squash(row[col.CurrentAddress]).indexOf(addrFilter) === -1) return;
    if (facilityFilter && fac !== facilityFilter) return;
    if (qualFilter && (qualFilter === '__unlisted' ? QUALIFICATIONS.indexOf(qual) !== -1 : qual !== qualFilter)) return;
    if (docsFilter) {
      var d = docs[ref];
      var docKey = docsVerified_(d) ? 'verified' : d && (d.id === 'Missing' || d.results === 'Missing') ? 'missing' : 'unverified';
      if (docKey !== docsFilter) return;
    }
    if (words.length) {
      var text = [ref, row[col.Name], row[col.Surname], row[col.SouthAfricanID], row[col.CellphoneNumber],
        row[col.LocalMunicipality], row[col.MunicipalWardNo], row[col.NearestFacility], row[col.CurrentAddress]].join(' ').toLowerCase();
      if (!words.every(function (w) { return text.indexOf(w) !== -1; })) return;
    }
    rows.push({ row: row, ref: ref, s: s, status: status, elsewhere: elsewhere, drawn: drawn });
  });
  // Status first, then those who chose this institution before those drawn from a nearby facility.
  rows.sort(function (a, b) {
    var oa = a.elsewhere ? 6 : SEL_ORDER[a.status], ob = b.elsewhere ? 6 : SEL_ORDER[b.status];
    return oa - ob || (a.drawn ? 1 : 0) - (b.drawn ? 1 : 0) || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0);
  });

  var link = function (row, h) { var v = String(row[col[h]] || ''); return /^https:\/\/drive\.google\.com\//.test(v) ? v : ''; };
  var shape = function (it) {
    var row = it.row, s = it.s;
    var qual = String(row[col.HighestSchoolLevel] || '');
    return {
      ref: it.ref,
      name: String(row[col.Name]), surname: String(row[col.Surname]),
      id: String(row[col.SouthAfricanID]).replace(/^'/, ''),
      gender: String(row[col.Gender]), age: applicantAge_(row, col, now),
      disability: String(row[col.DisabilityStatus]),
      cell: phoneText_(row[col.CellphoneNumber]),
      alt: phoneText_(row[col.AlternativeNumber]),
      address: String(row[col.CurrentAddress] || '').replace(/^'/, ''),
      district: displayDistrict_(String(row[col.District])),
      local: String(row[col.LocalMunicipality]), ward: wardOf_(row[col.MunicipalWardNo]),
      facility: String(row[col.NearestFacility]),
      qualification: qual, qualificationListed: QUALIFICATIONS.indexOf(qual) !== -1,
      channel: row[col.Channel] === 'Captured' ? 'Captured' : 'Online',
      paperDocs: String(row[col['Paper Documents']] || ''),
      idDoc: link(row, 'ID Document (link)'), resultsDoc: link(row, 'Proof of Results (link)'),
      receivedAt: String(row[col['Received At']] || ''), dateReceived: formatDay_(row[col['Date Received']]),
      groups: targetGroups_(row, col, now),
      status: it.status, reason: s ? s.reason : '', statusBy: s && it.status ? s.by : '', statusOn: s && it.status ? s.on : '',
      elsewhere: it.elsewhere ? s.institutionName : '',
      drawn: !!it.drawn,
      contract: (function () {
        var c = contracts[it.ref], stage = it.elsewhere ? '' : contractStage_(c, s);
        return { stage: stage, by: stage ? c.by : '', on: stage ? c.on : '' };
      })(),
      // Left out for anyone who may not see them (bank details).
      files: user.canUpload && it.status === 'Selected' && !it.elsewhere ? files[it.ref] || [] : undefined,
      // Only which documents were received, for the audit report: everyone may see that.
      received: it.status === 'Selected' && !it.elsewhere ? received_(files[it.ref]) : undefined,
      docs: docs[it.ref] ? { id: docs[it.ref].id, results: docs[it.ref].results, note: docs[it.ref].note,
        by: docs[it.ref].by, on: docs[it.ref].on } : { id: '', results: '', note: '', by: '', on: '' }
    };
  };

  var offset = Math.max(0, Math.floor(Number(data.offset) || 0));
  var page = data.all ? rows : rows.slice(offset, offset + PAGE_SIZE);
  return {
    ok: true,
    institution: { id: inst.id, name: inst.name, district: displayDistrict_(inst.district), local: inst.local,
      posts: inst.posts, onForm: !!inst.facility, takesFrom: inst.takesFrom, note: inst.note, sharesWith: sharesWith_(inst, allocs) },
    from: fromDistrict ? 'district' : source || 'institution',
    canSelect: !!user.canSelect,
    canUpload: !!user.canUpload,
    supportingKinds: EMP_SUPPORTING,
    targets: TARGETS,
    counts: counts,
    places: place.options(),
    columns: {
      facilities: Object.keys(facilities).sort().map(function (k) { return [k, facilities[k]]; }),
      qualifications: Object.keys(quals).sort(function (a, b) {
        var x = QUALIFICATIONS.indexOf(a), y = QUALIFICATIONS.indexOf(b);
        return (x === -1 ? 99 : x) - (y === -1 ? 99 : y) || (a < b ? -1 : 1);
      }).map(function (k) { return [k, quals[k], QUALIFICATIONS.indexOf(k) !== -1]; })
    },
    total: rows.length,
    offset: data.all ? 0 : offset,
    pageSize: PAGE_SIZE,
    rows: page.map(shape)
  };
}

/**
 * For the audit reports: everyone who worked on the selection, with what they
 * did and at which institutions, from the Selection History. Limited to one
 * institution (data.institution) or to the user's scope (data.district for
 * provincial users).
 */
function selectorsReport_(data, user) {
  ensureAllocationTabs_();
  var allocs = allocations_();
  var only = String(data.institution || '');
  var district = selectionScope_(data, user);
  var byName = {};
  allocs.forEach(function (a) {
    if (!canSee_(user, a.district)) return;
    if (only ? a.id !== only : district && a.district !== district) return;
    byName[a.name] = a;
  });
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SEL_LOG_SHEET);
  var n = sheet ? sheet.getLastRow() - 1 : 0;
  var rows = n > 0 ? sheet.getRange(2, 1, n, SEL_LOG_HEADERS.length).getValues() : [];
  var people = {};
  rows.forEach(function (h) {
    var inst = byName[String(h[3] || '').split(' > ').pop().trim()];
    if (!inst) return;
    var by = String(h[7] || '').trim();
    if (!by || by === 'System correction') return;
    var m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(by);
    var key = (m ? m[2] : by).toLowerCase();
    var p = people[key] || (people[key] = { name: m ? m[1] : by, username: m ? m[2] : '', access: '', actions: 0,
      to: {}, docChecks: 0, reasons: 0, contracts: 0, applicants: {}, insts: {}, first: null, last: null });
    var when = h[0] instanceof Date ? h[0] : new Date(h[0]);
    var from = String(h[4] || ''), to = String(h[5] || '');
    p.actions++;
    if (/^Documents:/.test(from) || /^Documents:/.test(to)) p.docChecks++;
    else if (/^Contract:/.test(from) || /^Contract:/.test(to)) p.contracts++;
    else if (/^Target reason/.test(from) || /^Target reason/.test(to)) p.reasons++;
    else p.to[to] = (p.to[to] || 0) + 1;
    if (h[1]) p.applicants[String(h[1])] = 1;
    p.insts[inst.name] = (p.insts[inst.name] || 0) + 1;
    if (!isNaN(when.getTime())) {
      if (!p.first || when < p.first) p.first = when;
      if (!p.last || when > p.last) p.last = when;
    }
  });
  var users = getUsersSheet_();
  if (users.getLastRow() > 1) {
    users.getRange(2, 1, users.getLastRow() - 1, 3).getDisplayValues().forEach(function (u) {
      var p = people[String(u[0]).trim().toLowerCase()];
      if (p) { p.access = u[2]; if (!p.name) p.name = u[1]; }
    });
  }
  var fmt = function (d) { return d ? Utilities.formatDate(d, TIME_ZONE, 'yyyy-MM-dd HH:mm') : ''; };
  var list = Object.keys(people).map(function (k) {
    var p = people[k];
    return {
      name: p.name, username: p.username, access: p.access, actions: p.actions, applicants: Object.keys(p.applicants).length,
      shortlisted: p.to.Shortlisted || 0, selected: p.to.Selected || 0, reserve: p.to.Reserve || 0,
      notSuitable: p.to['Not suitable'] || 0, withdrawn: p.to.Withdrawn || 0, cleared: p.to['Not reviewed'] || 0,
      docChecks: p.docChecks, reasons: p.reasons, contracts: p.contracts, first: fmt(p.first), last: fmt(p.last),
      institutions: Object.keys(p.insts).sort().map(function (nm) { return [nm, p.insts[nm]]; })
    };
  }).sort(function (a, b) { return b.actions - a.actions || (a.name < b.name ? -1 : 1); });
  return { ok: true, people: list };
}

/** HR gives an applicant a status at an institution (or clears it). Every change is logged. */
function select_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  if (!user.canSelect) {
    return { ok: false, error: 'forbidden', message: 'You can look at the selection lists, but not change them. Ask the administrator for selection access.' };
  }
  var status = String(data.status || '');
  if (status && SEL_STATUSES.indexOf(status) === -1) return bad('Choose a status from the list.');
  var reason = String(data.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (SEL_NEEDS_REASON[status] && !reason) return bad('Give a reason for "' + status + '".');
  var ref = String(data.ref || '').trim();

  ensureAllocationTabs_();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) {
    return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
  }
  try {
    var allocs = allocations_();
    var inst = null;
    allocs.forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
    if (!inst || !canSee_(user, inst.district)) return bad('That institution was not found. Refresh the page and try again.');

    var apps = getSheet_();
    var last = apps.getLastRow();
    var refs = last < 2 ? [] : apps.getRange(2, HEADERS.indexOf('Reference') + 1, last - 1, 1).getDisplayValues();
    var at = -1;
    for (var i = 0; i < refs.length; i++) if (refs[i][0] === ref) { at = i + 2; break; }
    if (at === -1) return bad('Application ' + ref + ' was not found.');
    var row = apps.getRange(at, 1, 1, HEADERS.length).getValues()[0];
    var col = {};
    HEADERS.forEach(function (h, j) { col[h] = j; });
    var applied = institutionMatcher_(allocs).all(row[col.NearestFacility], row[col.District]);
    if (applied.indexOf(inst) === -1 && districtCode_(row[col.District]) !== inst.district) {
      return bad('This applicant did not apply for ' + inst.name + ' and does not live in its district.');
    }

    var sel = selections_();
    var current = sel[ref] || null;
    var was = current ? current.status : '';
    if (status && current && SEL_ACTIVE[was] && current.institution !== inst.id) {
      return bad('This applicant is already ' + { Shortlisted: 'shortlisted', Selected: 'selected', Reserve: 'on reserve' }[was] +
        ' at ' + current.institutionName + '. Clear that status there first.');
    }
    var stageNow = contractStage_(contracts_()[ref], current);
    if (stageNow && status !== 'Selected') {
      return bad('This applicant\'s contract stage is "' + stageNow + '". Set it back to "Not sent" on the Appointed tab first ' +
        '(both changes are kept in the Selection History).');
    }
    if (status === 'Selected' && !docsVerified_(documentChecks_()[ref])) {
      return bad('Verify both the ID document and the proof of results before selecting this applicant.');
    }
    if (status === 'Selected' && !(current && was === 'Selected' && current.institution === inst.id)) {
      var taken = Object.keys(sel).filter(function (r) {
        return sel[r].status === 'Selected' && sel[r].institution === inst.id;
      }).length;
      if (taken >= inst.posts) {
        return bad('All ' + inst.posts + ' posts at ' + inst.name + ' are filled. Put this applicant on Reserve, ' +
          'or change someone else\'s status first.');
      }
    }
    var applicant = String(row[col.Name]) + ' ' + String(row[col.Surname]);
    if (status === was && (!current || current.institution === inst.id) && reason === (current ? current.reason : '')) {
      return { ok: true, status: status, unchanged: true };
    }

    // Applicants who chose this institution get preference over those drawn
    // from the nearby facility: every one of them must have a status first.
    if (SEL_ACTIVE[status] && !SEL_ACTIVE[was] && drawnFor_(inst, row[col.NearestFacility])) {
      var facs = apps.getRange(2, col.NearestFacility + 1, last - 1, 1).getValues();
      var waiting = 0;
      for (var k = 0; k < facs.length; k++) {
        if (inst.keys.indexOf(facilityKey_(facs[k][0])) === -1) continue;
        var sk = sel[refs[k][0]];
        if (!sk || !sk.status) waiting++;
      }
      if (waiting) {
        return bad('Applicants who chose ' + inst.name + ' get preference over those drawn from ' + inst.takesFrom + '. ' +
          waiting + ' of them ' + (waiting === 1 ? 'has' : 'have') + ' not been reviewed yet: give each a status ' +
          '(for example Shortlisted or Not suitable) first. Choose "Applied for ' + inst.name + ' directly" under Applicants to see them.');
      }
    }

    // Would this selection make the youth or women target unreachable at this institution?
    var targetNotes = [];
    if (status === 'Selected' && !(was === 'Selected' && current && current.institution === inst.id)) {
      var now0 = new Date();
      var have = { youth: 0, women: 0 }, selectedHere = 0;
      var rowOf = {};
      refs.forEach(function (r, j) { rowOf[r[0]] = j + 2; });
      Object.keys(sel).forEach(function (r) {
        if (sel[r].status !== 'Selected' || sel[r].institution !== inst.id || !rowOf[r]) return;
        selectedHere++;
        var g0 = targetGroups_(apps.getRange(rowOf[r], 1, 1, HEADERS.length).getValues()[0], col, now0);
        if (g0.youth) have.youth++;
        if (g0.women) have.women++;
      });
      var me = targetGroups_(row, col, now0);
      var openAfter = inst.posts - selectedHere - 1;
      var reasonsHere = targetReasons_()[inst.id] || {};
      var missing = [];
      ['youth', 'women'].forEach(function (k) {
        var need = Math.ceil(inst.posts * TARGETS[k] / 100);
        var after = have[k] + (me[k] ? 1 : 0);
        if (need - after > openAfter) {
          if (reasonsHere[k] && reasonsHere[k].reason) return;
          missing.push(k);
        }
      });
      if (missing.length) {
        var given = String(data.targetReason || '').replace(/\s+/g, ' ').trim().slice(0, 500);
        var names = missing.map(function (k) { return TARGET_NAMES[k].toLowerCase() + ' (' + TARGETS[k] + '%)'; }).join(' and ');
        if (!given) {
          return { ok: false, error: 'target-reason', targets: missing,
            message: 'With this selection the ' + names + ' target can no longer be met at ' + inst.name +
              '. Give the reason the target is not met, then save again.' };
        }
        missing.forEach(function (k) {
          saveTargetReason_(inst, k, given, user, reasonsHere[k] || null);
          targetNotes.push(TARGET_NAMES[k]);
        });
      }
    }

    var now = new Date();
    var by = user.name + ' (' + user.username + ')';
    var values = [ref, safeCell_(applicant), String(row[col.SouthAfricanID]).replace(/^'/, ''), displayDistrict_(inst.district),
      safeCell_(inst.name), status, safeCell_(reason), safeCell_(by), now,
      phoneText_(row[col.CellphoneNumber]), phoneText_(row[col.AlternativeNumber])];
    var sheet = selectionsSheet_();
    var target = current ? current.row : sheet.getLastRow() + 1;
    sheet.getRange(target, 1, 1, SEL_HEADERS.length).setNumberFormat('@');
    sheet.getRange(target, 9).setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange(target, 1, 1, SEL_HEADERS.length).setValues([values]);
    var log = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS);
    var logRow = log.getLastRow() + 1;
    log.getRange(logRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    log.getRange(logRow, 1, 1, SEL_LOG_HEADERS.length).setValues([[now, ref, safeCell_(applicant),
      safeCell_((current && current.institution !== inst.id && was ? current.institutionName + ' > ' : '') + inst.name),
      was || 'Not reviewed', status || 'Not reviewed', safeCell_(reason), safeCell_(by)]]);
    SpreadsheetApp.flush();
    bumpData_();
    return { ok: true, status: status, reason: reason, statusBy: by, targetReasons: targetNotes,
      statusOn: Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm') };
  } finally {
    lock.releaseLock();
  }
}

/** The contract stage of each Selected applicant, by reference number. */
function contracts_() {
  var sheet = headedSheet_(CONTRACT_SHEET, CONTRACT_HEADERS);
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, CONTRACT_HEADERS.length).getValues();
  var map = {};
  rows.forEach(function (r, i) {
    var ref = String(r[0]).trim();
    if (!ref) return;
    var on = r[7];
    map[ref] = {
      row: i + 2, institution: districtCode_(r[3]) + '|' + String(r[4]), stage: String(r[5] || '').trim(),
      by: String(r[6] || ''), on: on instanceof Date ? Utilities.formatDate(on, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(on || '')
    };
  });
  return map;
}

/** The contract stage of an applicant, only while they are Selected at that institution. */
function contractStage_(c, s) {
  return c && c.stage && s && s.status === 'Selected' && s.institution === c.institution ? c.stage : '';
}

/**
 * HR records how far the contract of a Selected applicant has got: Contract
 * sent, Contract signed, Appointed, or not sent (''). Logged in Selection History.
 */
function contract_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  if (!user.canSelect) {
    return { ok: false, error: 'forbidden', message: 'You can look at the selection lists, but not change them. Ask the administrator for selection access.' };
  }
  var stage = String(data.stage || '');
  if (stage && CONTRACT_STAGES.indexOf(stage) === -1) return bad('Choose a contract stage from the list.');
  var ref = String(data.ref || '').trim();

  ensureAllocationTabs_();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) {
    return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
  }
  try {
    var inst = null;
    allocations_().forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
    if (!inst || !canSee_(user, inst.district)) return bad('That institution was not found. Refresh the page and try again.');
    var s = selections_()[ref];
    if (!s || s.status !== 'Selected' || s.institution !== inst.id) {
      return bad('Only an applicant who is Selected at ' + inst.name + ' can get a contract stage here.');
    }
    var all = contracts_();
    var current = all[ref] || null;
    var was = contractStage_(current, s);
    if (was === stage) return { ok: true, unchanged: true, stage: stage };

    var now = new Date();
    var by = user.name + ' (' + user.username + ')';
    var sel = selectionsSheet_().getRange(s.row, 1, 1, 3).getValues()[0];
    var sheet = headedSheet_(CONTRACT_SHEET, CONTRACT_HEADERS);
    var target = current ? current.row : sheet.getLastRow() + 1;
    sheet.getRange(target, 1, 1, CONTRACT_HEADERS.length - 1).setNumberFormat('@');
    sheet.getRange(target, CONTRACT_HEADERS.length).setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange(target, 1, 1, CONTRACT_HEADERS.length).setValues([[ref, safeCell_(sel[1]), String(sel[2]).replace(/^'/, ''),
      displayDistrict_(inst.district), safeCell_(inst.name), stage, safeCell_(by), now]]);
    var log = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS);
    var logRow = log.getLastRow() + 1;
    log.getRange(logRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    log.getRange(logRow, 1, 1, SEL_LOG_HEADERS.length).setValues([[now, ref, safeCell_(sel[1]), safeCell_(inst.name),
      'Contract: ' + (was || 'not sent'), 'Contract: ' + (stage || 'not sent'), '', safeCell_(by)]]);
    SpreadsheetApp.flush();
    bumpData_();
    return { ok: true, stage: stage, by: by, on: Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm') };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Appointed: everyone Selected, from the contract onwards ---------- */

/**
 * Everyone Selected in the user's scope, with every step so far (who and
 * when): shortlisted, documents verified, selected, contract sent, signed,
 * received back, appointed, and the documents uploaded. The list of
 * applications is not read for this.
 */
function appointed_(data, user) {
  ensureAllocationTabs_();
  var district = selectionScope_(data, user);
  var key = 'appt1:' + dataVersion_() + ':' + ALLOCATIONS_VERSION + ':' + (district || 'all') + ':' + (user.canUpload ? 'U' : '-') +
    ':' + userPlaceName_(user);
  var out = cacheGet_(key);
  if (!out) {
    out = computeAppointed_(district, user);
    cachePut_(key, out);
  }
  out.canSelect = !!user.canSelect;
  out.canUpload = !!user.canUpload;
  out.canRemove = !!user.canUpload;   // this version can remove a wrong upload
  out.placeOnly = userPlaceName_(user);
  return out;
}

function computeAppointed_(district, user) {
  var allocs = allocations_(), insts = {};
  allocs.forEach(function (a) {
    if (!canSee_(user, a.district) || (district && a.district !== district)) return;
    if (!inUserPlace_(user, a)) return;   // local municipality or facility staff
    insts[a.id] = a;
  });
  var sel = selections_(), contracts = contracts_(), files = employeeFiles_(), docs = documentChecks_();
  var figures = applicationFigures_(allocs), now = new Date();
  var refs = Object.keys(sel).filter(function (ref) { return sel[ref].status === 'Selected' && insts[sel[ref].institution]; });
  var steps = {};
  refs.forEach(function (ref) { steps[ref] = {}; });
  historySteps_(steps);
  var rows = refs.map(function (ref) {
    var s = sel[ref], a = insts[s.institution], who = figures.person(ref, now), d = docs[ref], st = steps[ref];
    var c = contracts[ref], stage = contractStage_(c, s);
    if (docsVerified_(d)) st.verified = [d.on, d.by];
    if (!st.selected) st.selected = [s.on, s.by];
    // The Contracts tab has the last word on the stage it is at now.
    var at = { 'Contract sent': 'sent', 'Contract signed': 'signed', Appointed: 'appointed' }[stage];
    if (at) st[at] = [c.on, c.by];
    if (!stage) { delete st.sent; delete st.signed; delete st.appointed; }
    var m = /^EPWP-(\d{4})(\d\d)(\d\d)-/.exec(ref);
    if (m) st.applied = [m.slice(1).join('-'), who && who.paper ? 'Paper application' : 'Online'];
    return {
      ref: ref, name: s.applicant, surname: '', id: s.idNumber, cell: s.cell, alt: s.alt,
      institution: a.id, institutionName: a.name, district: displayDistrict_(a.district),
      groups: who ? who.groups : null, steps: st,
      contract: { stage: stage, by: stage ? c.by : '', on: stage ? c.on : '' },
      received: received_(files[ref]),
      files: user.canUpload ? files[ref] || [] : undefined   // bank details: only for those who may see them
    };
  });
  rows.sort(function (x, y) {
    var p = x.district + '|' + x.institutionName + '|' + x.name, q = y.district + '|' + y.institutionName + '|' + y.name;
    return p < q ? -1 : p > q ? 1 : 0;
  });
  return { ok: true, scope: scopeName_(user, district), generated: Utilities.formatDate(now, TIME_ZONE, "d MMMM yyyy 'at' HH:mm"),
    supportingKinds: EMP_SUPPORTING, rows: rows };
}

/** Fills in, from the Selection History, when each step was last taken and by whom: steps[ref].sent = [when, who]. */
function historySteps_(steps) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SEL_LOG_SHEET);
  var n = sheet ? sheet.getLastRow() - 1 : 0;
  if (n < 1) return;
  var ORDER = ['sent', 'signed', 'appointed'];
  var AT = { 'Contract: Contract sent': 0, 'Contract: Contract signed': 1, 'Contract: Appointed': 2, 'Contract: not sent': -1 };
  sheet.getRange(2, 1, n, SEL_LOG_HEADERS.length).getValues().forEach(function (h) {
    var st = steps[String(h[1]).trim()];
    if (!st) return;
    var to = String(h[5] || '');
    var stamp = [h[0] instanceof Date ? Utilities.formatDate(h[0], TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(h[0] || ''), String(h[7] || '')];
    if (to === 'Shortlisted') st.shortlisted = stamp;
    else if (to === 'Selected') st.selected = stamp;
    else if (AT[to] !== undefined) {
      ORDER.forEach(function (k, i) { if (i > AT[to]) delete st[k]; });   // set back: the later steps no longer count
      if (AT[to] >= 0) st[ORDER[AT[to]]] = stamp;
    }
  });
}

/** The details of one Selected person that the contract of employment needs. */
function contractDetails_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  if (!user.canSelect) return { ok: false, error: 'forbidden', message: 'Only HR with selection access can open the contracts.' };
  ensureAllocationTabs_();
  var inst = null;
  allocations_().forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
  var ref = String(data.ref || '').trim(), s = selections_()[ref];
  if (!inst || !canSee_(user, inst.district) || !s || s.status !== 'Selected' || s.institution !== inst.id) {
    return bad('That person is not on your list any more. Refresh the page and try again.');
  }
  var apps = getSheet_(), last = apps.getLastRow();
  var refs = last < 2 ? [] : apps.getRange(2, HEADERS.indexOf('Reference') + 1, last - 1, 1).getDisplayValues();
  for (var i = 0; i < refs.length; i++) {
    if (refs[i][0] !== ref) continue;
    var row = apps.getRange(i + 2, 1, 1, HEADERS.length).getValues()[0];
    return { ok: true, person: contractPerson_(row) };
  }
  return bad('Application ' + ref + ' was not found.');
}

/** What the contract of employment needs from a row of the Applications tab. */
function contractPerson_(row) {
  var get = function (h) { return String(row[HEADERS.indexOf(h)] || '').replace(/^'/, ''); };
  return { ref: get('Reference'), title: get('Title'), name: get('Name'), surname: get('Surname'), id: get('SouthAfricanID'),
    dob: idBirthDate_(get('SouthAfricanID')), gender: get('Gender'), email: get('EmailAddress'),
    disability: get('DisabilityStatus'), cell: phoneText_(get('CellphoneNumber')), address: get('CurrentAddress'),
    qualification: get('HighestSchoolLevel'), local: get('LocalMunicipality'), ward: wardOf_(get('MunicipalWardNo')) };
}

/**
 * For the bulk download and the marking after it: those of data.refs who are
 * Selected in this user's scope and whose contract is at the given stage now.
 */
function bulkPeople_(data, user, stage) {
  if (!user.canSelect) {
    return { ok: false, error: 'forbidden', message: 'You can look at the contracts, but not send them. Ask the administrator for selection access.' };
  }
  if (!Array.isArray(data.refs) || !data.refs.length || data.refs.length > 2000) {
    return { ok: false, error: 'invalid', message: 'There are no contracts to download.' };
  }
  var insts = {}, sel = selections_(), contracts = contracts_(), seen = {}, list = [];
  allocations_().forEach(function (a) { if (canSee_(user, a.district)) insts[a.id] = a; });
  data.refs.forEach(function (ref) {
    ref = String(ref).trim();
    var s = Object.prototype.hasOwnProperty.call(sel, ref) ? sel[ref] : null;
    if (seen[ref] || !s || s.status !== 'Selected' || !insts[s.institution]) return;
    seen[ref] = 1;
    if (contractStage_(contracts[ref], s) === stage) list.push({ ref: ref, s: s, inst: insts[s.institution], contract: contracts[ref] });
  });
  return { ok: true, list: list };
}

/**
 * The contract details of many people at once. Nothing is changed here. With data.pack everybody else Selected at the
 * same institutions comes along (contract: false), for the payroll spreadsheet and the bank forms.
 */
function bulkContracts_(data, user) {
  ensureAllocationTabs_();
  var found = bulkPeople_(data, user, data.again ? 'Contract sent' : '');
  if (!found.ok) return found;
  var want = {}, at = {};
  found.list.forEach(function (x) { want[x.ref] = x; at[x.inst.id] = x.inst; });
  if (data.pack) {
    var sel = selections_();
    Object.keys(sel).forEach(function (ref) {
      var s = sel[ref];
      if (!want[ref] && s.status === 'Selected' && at[s.institution]) want[ref] = { ref: ref, inst: at[s.institution], other: true };
    });
  }
  var people = [];
  readRows_(getSheet_(), ['Reference', 'Title', 'EmailAddress', 'Name', 'Surname', 'SouthAfricanID', 'Gender', 'DisabilityStatus', 'CurrentAddress',
    'CellphoneNumber', 'LocalMunicipality', 'MunicipalWardNo', 'HighestSchoolLevel']).forEach(function (row) {
    var x = want[String(row[HEADERS.indexOf('Reference')]).trim()];
    if (!x || x.done) return;
    x.done = true;
    var person = contractPerson_(row);
    person.contract = !x.other;
    person.institutionName = x.inst.name;
    person.district = displayDistrict_(x.inst.district);
    people.push(person);
  });
  return { ok: true, people: people, pack: !!data.pack };
}

/** After a bulk download: marks the contracts as sent, in one go, and logs each person in the Selection History. */
function bulkSent_(data, user) {
  ensureAllocationTabs_();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) {
    return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
  }
  try {
    var found = bulkPeople_(data, user, '');
    if (!found.ok) return found;
    if (!found.list.length) return { ok: true, marked: [] };
    var now = new Date(), by = safeCell_(user.name + ' (' + user.username + ')');
    var sheet = headedSheet_(CONTRACT_SHEET, CONTRACT_HEADERS), width = CONTRACT_HEADERS.length;
    var write = function (at, rows) {
      sheet.getRange(at, 1, rows.length, width - 1).setNumberFormat('@');
      sheet.getRange(at, width, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
      sheet.getRange(at, 1, rows.length, width).setValues(rows);
    };
    var added = [], history = [];
    found.list.forEach(function (x) {
      var line = [x.ref, safeCell_(x.s.applicant), x.s.idNumber, displayDistrict_(x.inst.district), safeCell_(x.inst.name),
        'Contract sent', by, now];
      if (x.contract) write(x.contract.row, [line]); else added.push(line);   // set back earlier: keep its row
      history.push([now, x.ref, safeCell_(x.s.applicant), safeCell_(x.inst.name), 'Contract: not sent', 'Contract: Contract sent',
        'Bulk download', by]);
    });
    if (added.length) write(sheet.getLastRow() + 1, added);
    var log = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS), at = log.getLastRow() + 1;
    log.getRange(at, 1, history.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    log.getRange(at, 1, history.length, SEL_LOG_HEADERS.length).setValues(history);
    SpreadsheetApp.flush();
    bumpData_();
    return { ok: true, marked: found.list.map(function (x) { return x.ref; }) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- employee documents (contracts, bank details, attendance registers) ---------- */

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/** A folder remembered by its id, so that renaming or moving it in Drive does no harm. */
function keptFolder_(key, name, parent) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(key);
  if (id) {
    try {
      var existing = DriveApp.getFolderById(id);
      if (!existing.isTrashed()) return existing;
    } catch (err) { /* folder was removed: make a new one below */ }
  }
  var folder = parent().createFolder(name);
  props.setProperty(key, folder.getId());
  return folder;
}

/** One of the three employee document folders. Call with the script lock held. */
function empFolder_(kind) {
  return keptFolder_('empFolder:' + kind, EMP_FOLDERS[kind], function () {
    return keptFolder_('empFolder:root', EMP_ROOT, function () {
      var parents = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
      return parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
    });
  });
}

function subFolder_(parent, name) {
  var found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}

function driveId_(link) {
  var m = /\/d\/([A-Za-z0-9_-]+)/.exec(link) || /[?&]id=([A-Za-z0-9_-]+)/.exec(link);
  return m ? m[1] : '';
}

/** The files uploaded for each employee, by reference number, oldest first. */
function employeeFiles_() {
  var sheet = headedSheet_(EMP_SHEET, EMP_HEADERS);
  var last = sheet.getLastRow();
  var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, EMP_HEADERS.length).getValues();
  var kinds = {};
  Object.keys(EMP_FOLDERS).forEach(function (k) { kinds[EMP_FOLDERS[k]] = k; });
  var map = {};
  rows.forEach(function (r) {
    var ref = String(r[0]).trim(), kind = kinds[String(r[5]).trim()], id = driveId_(String(r[8]));
    if (!ref || !kind || !id) return;
    var on = r[10];
    (map[ref] = map[ref] || []).push({ id: id, kind: kind, detail: String(r[6] || ''), by: String(r[9] || ''),
      on: on instanceof Date ? Utilities.formatDate(on, TIME_ZONE, 'yyyy-MM-dd HH:mm') : String(on || '') });
  });
  return map;
}

/** Which documents of one employee were received: the signed contract, kinds of supporting documents, register months. */
function received_(list) {
  var got = { contract: false, contractOn: '', contractBy: '', supporting: [], bank: false, register: [] };
  (list || []).forEach(function (f) {
    if (f.kind === 'contract') {
      if (!got.contract) { got.contract = true; got.contractOn = f.on; got.contractBy = f.by; }
      return;
    }
    if (got[f.kind].indexOf(f.detail) === -1) got[f.kind].push(f.detail);
    if (f.kind === 'supporting' && /^Bank/.test(f.detail)) got.bank = true;
  });
  got.register.sort();
  return got;
}

/**
 * The institution and selection of an employee whose documents this user may
 * upload or open: someone Selected at an institution the user can see.
 */
function employeeFor_(data, user) {
  if (!user.canUpload) {
    return { message: 'You may not upload or open employee documents. Ask the administrator for upload access.' };
  }
  ensureAllocationTabs_();
  var inst = null;
  allocations_().forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
  if (!inst || !canSee_(user, inst.district)) return { message: 'That institution was not found. Refresh the page and try again.' };
  if (!inUserPlace_(user, inst)) {
    return { message: 'You can only work with the documents of ' + userPlaceName_(user) + '.' };
  }
  var ref = String(data.ref || '').trim();
  var s = selections_()[ref];
  if (!s || s.status !== 'Selected' || s.institution !== inst.id) {
    return { message: 'Documents can only be uploaded for someone who is Selected at ' + inst.name + '.' };
  }
  return { ref: ref, inst: inst, selection: s };
}

/**
 * Saves one document of an employee to Drive: <folder> / <district> /
 * <institution>, and lists it in the Employee Documents tab.
 */
function employeeUpload_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var kind = String(data.kind || '');
  if (!Object.prototype.hasOwnProperty.call(EMP_FOLDERS, kind)) return bad('Choose which document you are uploading.');
  var detail = String(data.detail || '');
  if (kind === 'contract') detail = '';
  if (kind === 'supporting' && EMP_SUPPORTING.indexOf(detail) === -1) return bad('Choose what kind of supporting document it is.');
  if (kind === 'register' && !/^20\d\d-(0[1-9]|1[0-2])$/.test(detail)) return bad('Choose the month of the attendance register.');
  var doc = data.file;
  if (!doc || typeof doc.data !== 'string' || !doc.data) return bad('Choose a file to upload.');
  if (!Object.prototype.hasOwnProperty.call(FILE_TYPES, doc.type)) return bad('The document must be a PDF file or a photo (JPG or PNG).');
  if (doc.data.length * 0.75 > EMP_MAX_BYTES + 3) return bad('The file is too big. It must be smaller than 10 MB.');
  if (!/^[A-Za-z0-9+\/]+=*$/.test(doc.data)) return bad('The file could not be read. Please choose it again.');

  var emp = employeeFor_(data, user);
  if (emp.message) return bad(emp.message);
  var sel = selectionsSheet_().getRange(emp.selection.row, 1, 1, 3).getValues()[0];
  var applicant = String(sel[1]).replace(/^'/, '');
  var earlier = (employeeFiles_()[emp.ref] || []).filter(function (f) { return f.kind === kind && f.detail === detail; }).length;
  var part = function (t) { return String(t).replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, ''); };
  var name = [part(applicant).slice(0, 60), part(emp.ref), EMP_FILE_LABELS[kind]].concat(detail ? [part(detail)] : [])
    .concat([earlier + 1]).join('_') + '.' + FILE_TYPES[doc.type];

  // Only finding the folder needs the lock (so that it is not made twice); saving the file is slow.
  var folder = withLock_(function () {
    return subFolder_(subFolder_(empFolder_(kind), displayDistrict_(emp.inst.district)), emp.inst.name);
  });
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(doc.data), doc.type, name));
  var now = new Date(), by = user.name + ' (' + user.username + ')';
  try {
    withLock_(function () {
      var sheet = headedSheet_(EMP_SHEET, EMP_HEADERS);
      var row = sheet.getLastRow() + 1;
      sheet.getRange(row, 1, 1, EMP_HEADERS.length - 1).setNumberFormat('@');
      sheet.getRange(row, EMP_HEADERS.length).setNumberFormat('yyyy-mm-dd hh:mm');
      sheet.getRange(row, 1, 1, EMP_HEADERS.length).setValues([[emp.ref, safeCell_(applicant), String(sel[2]).replace(/^'/, ''),
        displayDistrict_(emp.inst.district), safeCell_(emp.inst.name), EMP_FOLDERS[kind], detail, name, file.getUrl(), safeCell_(by), now]]);
      SpreadsheetApp.flush();
      bumpData_();
    });
  } catch (err) {
    trash_({ file: file });   // never a file in Drive that is not on the list
    throw err;
  }
  return { ok: true, file: { id: file.getId(), kind: kind, detail: detail, by: by,
    on: Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm') } };
}

/** Opens one uploaded employee document. Only files listed for that employee; every view is logged. */
function employeeDocument_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var emp = employeeFor_(data, user);
  if (emp.message) return bad(emp.message);
  var entry = (employeeFiles_()[emp.ref] || []).filter(function (f) { return f.id === String(data.file || ''); })[0];
  if (!entry) return bad('That document was not found. Refresh the page and try again.');
  var file;
  try { file = DriveApp.getFileById(entry.id); } catch (err) { return bad('The document could not be found in Drive.'); }
  if (file.isTrashed()) return bad('The document has been deleted from Drive.');
  var blob = file.getBlob();
  var applicant = String(selectionsSheet_().getRange(emp.selection.row, 2).getValues()[0][0]).replace(/^'/, '');
  logDocumentView_(user, emp.ref, applicant, EMP_FOLDERS[entry.kind] + (entry.detail ? ': ' + entry.detail : ''));
  return { ok: true, name: file.getName(), type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

/**
 * Removes an employee document that was uploaded by mistake (wrong person, wrong folder, unreadable).
 * Only the person who uploaded it, or a provincial user, may remove it, and a reason is required.
 * The file goes to the Drive trash (it can be restored for 30 days), its row leaves the Employee
 * Documents tab, and the removal is logged in the Selection History.
 * The last signed contract of someone who is Appointed cannot be removed: upload the right one first.
 */
function employeeRemove_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var reason = String(data.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (reason.length < 5) return bad('Give the reason the document is removed, for example "Supporting document uploaded under contracts".');
  var emp = employeeFor_(data, user);
  if (emp.message) return bad(emp.message);
  var fileId = String(data.file || '');
  return withLock_(function () {
    var sheet = headedSheet_(EMP_SHEET, EMP_HEADERS);
    var last = sheet.getLastRow();
    var rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, EMP_HEADERS.length).getValues();
    var at = -1;
    rows.forEach(function (r, i) { if (String(r[0]).trim() === emp.ref && driveId_(String(r[8])) === fileId) at = i; });
    if (at === -1) return bad('That document was not found. It may already have been removed: refresh the page.');
    var row = rows[at], folder = String(row[5]).trim(), uploader = String(row[9]);
    var mine = uploader.toLowerCase().slice(-(user.username.length + 2)) === '(' + user.username + ')';
    if (!mine && !user.provincial) {
      return bad('Only ' + uploader.replace(/ \(.*\)$/, '') + ', who uploaded this document, or the provincial office can remove it.');
    }
    if (folder === EMP_FOLDERS.contract) {
      var contracts = rows.filter(function (r) { return String(r[0]).trim() === emp.ref && String(r[5]).trim() === EMP_FOLDERS.contract; }).length;
      var stage = contractStage_(contracts_()[emp.ref], emp.selection);
      if (contracts === 1 && stage === 'Appointed') {
        return bad('This person is Appointed and this is the only signed contract. Upload the correct signed contract first, then remove this one.');
      }
    }
    sheet.deleteRow(at + 2);
    try { DriveApp.getFileById(fileId).setTrashed(true); } catch (err) { console.error(err); }   // the list is what counts
    var by = user.name + ' (' + user.username + ')', now = new Date();
    var log = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS), logRow = log.getLastRow() + 1;
    log.getRange(logRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    log.getRange(logRow, 1, 1, SEL_LOG_HEADERS.length).setValues([[now, emp.ref, safeCell_(row[1]), safeCell_(emp.inst.name),
      'Upload: ' + folder + (row[6] ? ': ' + row[6] : '') + ': ' + safeCell_(row[7]) + ' (by ' + safeCell_(uploader) + ')', 'Removed',
      safeCell_(reason), safeCell_(by)]]);
    SpreadsheetApp.flush();
    bumpData_();
    return { ok: true };
  });
}

/**
 * HR records the document check for one applicant: ID document and proof of
 * results each Verified, Missing or not checked (''), with an optional note.
 * Logged in Selection History. A Selected applicant must stay fully verified.
 */
function verify_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  if (!user.canSelect) {
    return { ok: false, error: 'forbidden', message: 'You can look at the selection lists, but not change them. Ask the administrator for selection access.' };
  }
  var idDoc = String(data.id || ''), results = String(data.results || '');
  if ((idDoc && DOC_VALUES.indexOf(idDoc) === -1) || (results && DOC_VALUES.indexOf(results) === -1)) {
    return bad('Choose Verified or Missing for each document.');
  }
  var note = String(data.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  var ref = String(data.ref || '').trim();

  ensureAllocationTabs_();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) {
    return { ok: false, error: 'busy', message: 'The system is busy. Please try again in a minute.' };
  }
  try {
    var allocs = allocations_();
    var inst = null;
    allocs.forEach(function (a) { if (a.id === String(data.institution || '')) inst = a; });
    if (!inst || !canSee_(user, inst.district)) return bad('That institution was not found. Refresh the page and try again.');

    var apps = getSheet_();
    var last = apps.getLastRow();
    var refs = last < 2 ? [] : apps.getRange(2, HEADERS.indexOf('Reference') + 1, last - 1, 1).getDisplayValues();
    var at = -1;
    for (var i = 0; i < refs.length; i++) if (refs[i][0] === ref) { at = i + 2; break; }
    if (at === -1) return bad('Application ' + ref + ' was not found.');
    var row = apps.getRange(at, 1, 1, HEADERS.length).getValues()[0];
    var col = {};
    HEADERS.forEach(function (h, j) { col[h] = j; });
    var applied = institutionMatcher_(allocs).all(row[col.NearestFacility], row[col.District]);
    if (applied.indexOf(inst) === -1 && districtCode_(row[col.District]) !== inst.district) {
      return bad('This applicant did not apply for ' + inst.name + ' and does not live in its district.');
    }

    var sel = selections_()[ref];
    if (sel && sel.status === 'Selected' && !(idDoc === 'Verified' && results === 'Verified')) {
      return bad('This applicant is Selected at ' + sel.institutionName + ', so both documents must stay verified. ' +
        'Change the status first if a document is in doubt.');
    }

    var docs = documentChecks_();
    var current = docs[ref] || null;
    if (current && current.id === idDoc && current.results === results && current.note === note) {
      return { ok: true, unchanged: true };
    }
    var now = new Date();
    var by = user.name + ' (' + user.username + ')';
    var applicant = String(row[col.Name]) + ' ' + String(row[col.Surname]);
    var channel = row[col.Channel] === 'Captured' ? 'Paper' : 'Online';
    var sheet = headedSheet_(DOC_SHEET, DOC_HEADERS);
    var target = current ? current.row : sheet.getLastRow() + 1;
    sheet.getRange(target, 1, 1, DOC_HEADERS.length - 1).setNumberFormat('@');
    sheet.getRange(target, DOC_HEADERS.length).setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange(target, 1, 1, DOC_HEADERS.length).setValues([[ref, safeCell_(applicant),
      String(row[col.SouthAfricanID]).replace(/^'/, ''), channel, idDoc, results, safeCell_(note), safeCell_(by), now]]);
    var describe = function (d) {
      return 'Documents: ID ' + ((d && d.id) || 'not checked') + ', results ' + ((d && d.results) || 'not checked');
    };
    var log = headedSheet_(SEL_LOG_SHEET, SEL_LOG_HEADERS);
    var logRow = log.getLastRow() + 1;
    log.getRange(logRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    log.getRange(logRow, 1, 1, SEL_LOG_HEADERS.length).setValues([[now, ref, safeCell_(applicant), safeCell_(inst.name),
      describe(current), describe({ id: idDoc, results: results }), safeCell_(note), safeCell_(by)]]);
    SpreadsheetApp.flush();
    bumpData_();
    return { ok: true, docs: { id: idDoc, results: results, note: note, by: by,
      on: Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm') } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * A supporting document (ID or proof of results) for a signed-in staff member.
 * The file is read from Drive by the script (running as the Sheet owner), so
 * staff never need their own access to the Drive folder, and the folder stays
 * private. The same access rule as the lists applies: district staff only for
 * applicants of their district, or of an institution of their district they
 * may select for. Every view is logged in the Document Views tab.
 */
function document_(data, user) {
  var bad = function (message) { return { ok: false, error: 'invalid', message: message }; };
  var which = data.which === 'results' ? 'Proof of Results (link)' : data.which === 'id' ? 'ID Document (link)' : '';
  if (!which) return bad('Choose a document.');
  var ref = String(data.ref || '').trim();
  var apps = getSheet_();
  var last = apps.getLastRow();
  var refs = last < 2 ? [] : apps.getRange(2, HEADERS.indexOf('Reference') + 1, last - 1, 1).getDisplayValues();
  var at = -1;
  for (var i = 0; i < refs.length; i++) if (refs[i][0] === ref) { at = i + 2; break; }
  if (at === -1) return bad('Application ' + ref + ' was not found.');
  var row = apps.getRange(at, 1, 1, HEADERS.length).getValues()[0];
  var col = {};
  HEADERS.forEach(function (h, j) { col[h] = j; });

  var allowed = canSee_(user, row[col.District]);
  if (!allowed) {
    // An applicant of a neighbouring district who applied at one of this user's institutions.
    var allocs = allocations_();
    allowed = institutionMatcher_(allocs).all(row[col.NearestFacility], row[col.District])
      .some(function (a) { return canSee_(user, a.district); });
  }
  if (!allowed) return bad('You may not open the documents of this applicant.');

  var link = String(row[col[which]] || '');
  var m = /\/d\/([A-Za-z0-9_-]+)/.exec(link) || /[?&]id=([A-Za-z0-9_-]+)/.exec(link);
  if (!m) return bad('There is no uploaded document for this applicant. For a paper application, check the paper file.');
  var file;
  try { file = DriveApp.getFileById(m[1]); } catch (err) { return bad('The document could not be found in Drive.'); }
  if (file.isTrashed()) return bad('The document has been deleted from Drive.');
  var blob = file.getBlob();
  var label = which === 'ID Document (link)' ? 'ID document' : 'Proof of results';
  logDocumentView_(user, ref, String(row[col.Name]) + ' ' + String(row[col.Surname]), label);
  return { ok: true, name: file.getName(), type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

function logDocumentView_(user, ref, applicant, label) {
  try {
    var sheet = headedSheet_(DOC_VIEWS_SHEET, DOC_VIEWS_HEADERS);
    var r = sheet.getLastRow() + 1;
    sheet.getRange(r, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sheet.getRange(r, 1, 1, DOC_VIEWS_HEADERS.length).setValues([[new Date(), user.username, safeCell_(user.name),
      safeCell_(user.district), ref, safeCell_(applicant), label]]);
  } catch (err) { console.error(err); }
}

/** "Ward 07", "07" or 7 as "7"; anything else as typed. */
function wardOf_(v) {
  var w = String(v === undefined || v === null ? '' : v).replace(/^'/, '').replace(/^ward\s*/i, '').trim();
  return /^\d+$/.test(w) ? String(Number(w)) : w;
}

/**
 * Local municipality and ward filters for a list, and the choices for them
 * (with counts) taken from the rows before these two filters. Wards are only
 * offered within a local municipality, because ward numbers repeat across
 * municipalities; their value is "<municipality>|<ward>".
 */
function placeFilter_(data) {
  var local = String(data.local || '').trim(), ward = String(data.ward || '').trim();
  var locals = {}, wards = {};
  return {
    count: function (row, col) {
      var l = String(row[col.LocalMunicipality] || '').trim() || 'Not recorded';
      locals[l] = (locals[l] || 0) + 1;
      var w = wardOf_(row[col.MunicipalWardNo]) || 'Not recorded';
      var key = l + '|' + w;
      wards[key] = (wards[key] || 0) + 1;
    },
    keep: function (row, col) {
      var l = String(row[col.LocalMunicipality] || '').trim() || 'Not recorded';
      if (local && l !== local) return false;
      if (ward && l + '|' + (wardOf_(row[col.MunicipalWardNo]) || 'Not recorded') !== ward) return false;
      return true;
    },
    options: function () {
      var lk = Object.keys(locals).sort();
      var useLocal = local || (lk.length === 1 ? lk[0] : '');
      var wk = useLocal ? Object.keys(wards).filter(function (k) { return k.split('|')[0] === useLocal; }) : [];
      wk.sort(function (a, b) {
        var x = a.split('|')[1], y = b.split('|')[1];
        return (Number(x) || 1e9) - (Number(y) || 1e9) || (x < y ? -1 : 1);
      });
      return {
        locals: lk.map(function (k) { return [k, locals[k]]; }),
        wards: wk.map(function (k) { return [k, k.split('|')[1], wards[k]]; }),
        local: local, ward: ward
      };
    }
  };
}

/** The applications a staff member may see, newest first, after the filters. */
function filterApplications_(data, user, names) {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  var values = names ? readRows_(sheet, names.concat(['District', 'Channel', 'Reference', 'Name', 'Surname',
    'SouthAfricanID', 'CellphoneNumber', 'LocalMunicipality', 'MunicipalWardNo', 'NearestFacility'])) :
    last < 2 ? [] : sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
  var col = {};
  HEADERS.forEach(function (h, i) { col[h] = i; });

  var district = user.provincial ? districtCode_(data.district) : user.districtCode;
  var channel = data.channel === 'Online' || data.channel === 'Captured' ? data.channel : '';
  var words = String(data.search || '').toLowerCase().replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(String);

  var inScope = [];
  for (var i = values.length - 1; i >= 0; i--) {
    var row = values[i];
    var rowDistrict = String(row[col.District]);
    if (!canSee_(user, rowDistrict)) continue;
    if (district && districtCode_(rowDistrict) !== district) continue;
    inScope.push(row);
  }

  var counts = { all: inScope.length, online: 0, captured: 0 };
  var place = placeFilter_(data);
  var matches = inScope.filter(function (row) {
    var rowChannel = row[col.Channel] === 'Captured' ? 'Captured' : 'Online';
    if (rowChannel === 'Captured') counts.captured++; else counts.online++;
    place.count(row, col);
    if (!place.keep(row, col)) return false;
    if (channel && rowChannel !== channel) return false;
    if (!words.length) return true;
    var text = [row[col.Reference], row[col.Name], row[col.Surname], row[col.SouthAfricanID],
      row[col.CellphoneNumber], row[col.LocalMunicipality], row[col.NearestFacility]].join(' ').toLowerCase();
    return words.every(function (w) { return text.indexOf(w) !== -1; });
  });

  return { col: col, matches: matches, counts: counts, district: district, places: place.options() };
}

/* =====================================================================
 * Supporting documents
 * ===================================================================== */

function getFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('folderId');
  if (id) {
    try {
      var existing = DriveApp.getFolderById(id);
      if (!existing.isTrashed()) return existing;
    } catch (err) { /* folder was removed: make a new one below */ }
  }
  // Put the folder next to this spreadsheet so that it is easy to find.
  var parents = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
  var parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  var folder = parent.createFolder(FOLDER_NAME);
  props.setProperty('folderId', folder.getId());
  return folder;
}

/** The sub-folder for one district, created the first time it is needed. */
function getDistrictFolder_(district) {
  var name = displayDistrict_(district) || 'Unknown district';
  var root = getFolder_();
  var found = root.getFoldersByName(name);
  return found.hasNext() ? found.next() : root.createFolder(name);
}

/**
 * Online applications must include both documents. Captured paper
 * applications may include scans, but do not have to.
 */
function validateDocuments_(docs, required) {
  var missing = 'Please attach both supporting documents. Refresh the page and try again.';
  if (!docs || typeof docs !== 'object') return required ? missing : '';
  for (var i = 0; i < DOCUMENTS.length; i++) {
    var doc = docs[DOCUMENTS[i]];
    if (!doc) {
      if (required) return missing;
      continue;
    }
    if (typeof doc.data !== 'string' || !doc.data) return missing;
    if (!FILE_TYPES[doc.type]) return 'Supporting documents must be photos (JPG or PNG) or PDF files.';
    if (!/^[A-Za-z0-9+\/]+=*$/.test(doc.data)) return 'A supporting document could not be read. Please choose the file again.';
    if (doc.data.length * 0.75 > MAX_FILE_BYTES) return 'A supporting document is too big. Each file must be smaller than 4 MB.';
  }
  return '';
}

/** Saves the files to the district's Drive folder. Returns { IDCopy: file, ... }. */
function saveDocuments_(record, docs) {
  var saved = {};
  if (!docs) return saved;
  var keys = DOCUMENTS.filter(function (key) { return docs[key]; });
  if (!keys.length) return saved;
  var folder = getDistrictFolder_(record.District);
  try {
    keys.forEach(function (key) {
      var doc = docs[key];
      var name = record.SouthAfricanID + '_' + key + '.' + FILE_TYPES[doc.type];
      var blob = Utilities.newBlob(Utilities.base64Decode(doc.data), doc.type, name);
      saved[key] = folder.createFile(blob);
    });
  } catch (err) {
    trash_(saved);
    throw err;
  }
  return saved;
}

/** Once the reference number is known, put it at the front of the file names. */
function nameDocuments_(saved, ref, record) {
  var owner = (record.Surname + '_' + record.Name).replace(/[^A-Za-z0-9]+/g, '_').slice(0, 60);
  Object.keys(saved).forEach(function (key) {
    var file = saved[key];
    var ext = file.getName().split('.').pop();
    try {
      file.setName(ref + '_' + owner + '_' + DOCUMENT_FILE_LABELS[key] + '.' + ext);
      file.setDescription('EPWP application ' + ref + ', ID number ' + record.SouthAfricanID);
    } catch (err) { console.error(err); }
  });
}

function trash_(saved) {
  Object.keys(saved || {}).forEach(function (key) {
    try { saved[key].setTrashed(true); } catch (err) { console.error(err); }
  });
}

/* =====================================================================
 * Validation
 * ===================================================================== */

/** Keep only the known fields, as trimmed strings of a sensible length. */
function clean_(data) {
  var out = {};
  FIELDS.forEach(function (f) {
    var v = data[f];
    if (Array.isArray(v)) v = v.join(', ');
    v = (v === null || v === undefined) ? '' : String(v);
    out[f] = v.replace(/\s+/g, ' ').trim().slice(0, f === 'CurrentAddress' ? 300 : 200);
  });
  out.SouthAfricanID = out.SouthAfricanID.replace(/\D/g, '');
  ['CellphoneNumber', 'AlternativeNumber'].forEach(function (f) {
    out[f] = out[f].replace(/[^\d+]/g, '').replace(/^\+27/, '0');
  });
  return out;
}

function cleanCapture_(data) {
  var text = function (v, max) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); };
  var paper = [];
  if (data.PaperID === true) paper.push('ID copy');
  if (data.PaperResults === true) paper.push('Results copy');
  return {
    ReceivedDate: text(data.ReceivedDate, 10),
    ReceivedAt: text(data.ReceivedAt, 120),
    PaperDocuments: paper.length ? paper.join(', ') : 'None',
    SignedOnPaper: data.SignedOnPaper === true
  };
}

function validate_(r, data, captured) {
  for (var i = 0; i < REQUIRED.length; i++) {
    if (!r[REQUIRED[i]]) return 'Please complete all the required fields (' + REQUIRED[i] + ').';
  }
  if (!captured && data.Consent !== true && data.Consent !== 'Yes') return 'Consent is required to apply.';

  var dob = idBirthDate_(r.SouthAfricanID);
  if (!dob) return 'The South African ID number is not valid.';
  if (r.DateOfBirth !== dob) return 'The date of birth does not match the ID number.';
  var age = ageOn_(dob, new Date());
  if (age < MIN_AGE || age > MAX_AGE) return 'These positions are for people aged ' + MIN_AGE + ' to ' + MAX_AGE + '.';
  if (QUALIFICATIONS.indexOf(r.HighestSchoolLevel) === -1) return 'Please choose a qualification from the list.';

  if (!/^0\d{9}$/.test(r.CellphoneNumber)) return 'The cellphone number must have 10 digits and start with 0.';
  if (r.AlternativeNumber && !/^0\d{9}$/.test(r.AlternativeNumber)) return 'The alternative number must have 10 digits and start with 0.';
  if (r.EmailAddress && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.EmailAddress)) return 'The email address is not valid.';
  if (!/^\d{1,3}$/.test(r.MunicipalWardNo) || Number(r.MunicipalWardNo) < 1) return 'The ward number is not valid.';
  if (r.DisabilityStatus !== 'Yes' && r.DisabilityStatus !== 'No') return 'Please answer the disability question.';
  return '';
}

function validateCapture_(c) {
  if (!c.SignedOnPaper) return 'Confirm that the applicant signed the declaration and consent on the paper form.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.ReceivedDate)) return 'Enter the date the paper application was received.';
  var today = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
  if (c.ReceivedDate > today) return 'The date received cannot be in the future.';
  return '';
}

/** Returns the birth date (yyyy-mm-dd) held in a valid SA ID number, else ''. */
function idBirthDate_(id) {
  if (!/^\d{13}$/.test(id)) return '';
  if (id.charAt(10) !== '0' && id.charAt(10) !== '1') return '';

  // Luhn check digit.
  var sum = 0;
  for (var i = 0; i < 13; i++) {
    var d = Number(id.charAt(12 - i));
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  if (sum % 10 !== 0) return '';

  var yy = Number(id.substr(0, 2)), mm = Number(id.substr(2, 2)), dd = Number(id.substr(4, 2));
  var thisYY = new Date().getFullYear() % 100;
  var year = (yy <= thisYY ? 2000 : 1900) + yy;
  var date = new Date(Date.UTC(year, mm - 1, dd));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== mm - 1 || date.getUTCDate() !== dd) return '';
  return year + '-' + ('0' + mm).slice(-2) + '-' + ('0' + dd).slice(-2);
}

function ageOn_(isoDate, today) {
  var p = isoDate.split('-').map(Number);
  var age = today.getFullYear() - p[0];
  if (today.getMonth() + 1 < p[1] || (today.getMonth() + 1 === p[1] && today.getDate() < p[2])) age--;
  return age;
}

/** Stop text such as "=IMPORTXML(...)" from being run as a spreadsheet formula. */
function safeCell_(value) {
  value = String(value === undefined ? '' : value);
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
