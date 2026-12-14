# EPWP General Workers - advert and online application

Public advert and online application form for the Eastern Cape Department of
Health EPWP General Worker positions. The page is static (GitHub Pages) and saves each application to a
Google Sheet through a Google Apps Script web app.

```
index.html              Advert + application form
assets/config.js        Apps Script URL, age range and closing date
assets/units.js         District > Municipality > Hospital lists (generated)
assets/logo.png         Department of Health logo
apps-script/Code.gs     Backend - paste into the Google Sheet's Apps Script
tools/build_units.py    Rebuilds assets/units.js from docs/EC_EPWP.csv
tools/build_allocations.py  Posts per institution into Code.gs
docs/                   Source lists (reporting units, database fields)
```

## 1. Set up the Google Sheet backend

1. Create a new Google Sheet, for example "EPWP Applications".
2. Open **Extensions > Apps Script**, delete the sample code and paste in the
   contents of `apps-script/Code.gs`. Save.
3. Choose the function **setup** and press **Run**. Approve the permissions.
   "Applications" and "Users" tabs with column headings appear in the Sheet.
   A Drive folder called "EPWP Applications - Supporting Documents" is created
   next to the Sheet in your Google Drive.
4. Press **Deploy > New deployment**, type **Web app**, and set
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy the **Web app URL** (it ends in `/exec`).
6. Paste it into `assets/config.js` in place of
   `PASTE_YOUR_APPS_SCRIPT_WEB_APP_URL_HERE`.

If you change `Code.gs` later, run **setup** again (Google may ask for new
permissions, for example Drive), then use **Deploy > Manage deployments > Edit >
Version: New version** so the same URL keeps working.

The closing date and the age range are set in two places that must agree:
`assets/config.js` (what applicants see) and the top of `Code.gs` (what the
backend enforces).

## 2. Publish on GitHub Pages

```
git init
git add .
git commit -m "EPWP application site"
git branch -M main
git remote add origin https://github.com/<account>/<repository>.git
git push -u origin main
```

On GitHub open **Settings > Pages**, choose **Deploy from a branch**, branch
**main**, folder **/ (root)**, and save. The site is live a minute or two later
at `https://<account>.github.io/<repository>/`.

## 3. Test

Open the live site, complete the form and submit. A new row should appear in
the Applications tab and the page should show a reference number
(EPWP-000001). Submitting the same ID number again must be refused.

## District office capturing (paper applications)

Staff at the District Offices capture paper applications on the same website:

**https://boetav.github.io/ecdoh-epwp_applications/capture.html**
(or use the link at the bottom of the public page).

- **Requesting an account:** capturers open the sign-in page and choose
  **Request a capturer account**. They fill in their details, pick their
  access (one district, or Provincial for Head Office) and choose their own
  username and password. The request is added to the **Users** tab as
  `Pending`, and the spreadsheet owner gets an email. A pending account
  cannot sign in.
- **Paper form for audit:** capturers must still print, sign and hand in the
  [Capturer Registration Form](docs/EPWP_Capturer_Registration_Form.pdf),
  approved by their supervisor. The request page links to it.
- **Approving:** once the signed form is in, choose **EPWP > Approve account
  requests**. Each waiting request is shown in turn: Yes approves it (records
  "Paper form received", who approved and when), No declines it, Cancel
  leaves it for later. Then let the capturer know they can sign in.
- **Adding someone directly** is still possible with **EPWP > Add a
  capturing user**; the system then makes a password and shows it once.
- Passwords are stored in coded form, so nobody can read them in the Sheet.
- **What each user can see:** a district user captures and sees only
  applicants who live in their district (online and captured). The District
  box on their capture form is fixed to their district. A provincial user
  captures for any district and sees everyone. To change someone's access,
  pick a different value in the **District** column of the Users tab.
- **View applications:** signed-in staff can open **View applications** to
  list, search and filter the applications they are allowed to see, newest
  first, with links to uploaded documents. The document links open only for
  people the Drive folder has been shared with.
- **Download to Excel:** the View applications screen has a **Download to
  Excel** button. It downloads every application in the list currently
  shown (the user's own district, or for provincial users all districts or
  the district they picked, plus any search or Online/Captured filter) as an
  `.xlsx` file. ID and phone numbers keep their leading zeros, and document
  links are clickable. Every download is recorded in the **Downloads** tab
  of the Sheet (who, when, what and how many rows).
- **Forgotten password or locked out** (5 wrong tries locks an account for
  15 minutes): **EPWP > Reset a user's password** gives a new one.
- **Stopping access:** change **Active** to `No` in the Users tab. It takes
  effect immediately, even for someone already signed in.
- **Sign-in lasts 6 hours**, or until the browser tab is closed. If it runs
  out while capturing, the form keeps what was typed; sign in again and save.
- **Each captured row** in the Applications tab shows Channel = `Captured`,
  **Captured By** (name and username), **Captured By District**, **Date
  Received** (from the paper form), **Received At**, and which **Paper
  Documents** were handed in. Online rows show Channel = `Online`.
- **Capturing is not stopped by the online closing date**, so paper forms
  handed in on time can be captured afterwards.
- The same rules apply as online (age 18 to 45, the listed qualifications,
  one application per ID number). Scans of the documents are optional.

### When someone who was captured applies online

As soon as an applicant types their surname and ID number on the online form,
the system checks for an earlier application. If one exists and the surname
matches, they see "Your application has already been received", their
reference number, and where and when their paper application was received.
If the surname does not match, they are only told that an application with
that ID number exists and to contact their District Office, so nobody can look
up someone else's reference number.

Staff capturing a paper application see a warning as soon as they type an ID
number that is already on the system: with the reference number and who
captured it for their own district, or only "already on the system for an
applicant in <district>" for another district.

### Dashboard

Signed-in staff choose **Dashboard** in the staff bar. It shows how many
applications have been received and breaks them down by gender, disability,
age group, how they applied (online or captured), qualification, nearest
facility, and per day. It also shows them by district (for the whole province)
or by local municipality (for one district).

- District users only see their own district. They can narrow it to one of
  their local municipalities.
- Provincial users choose **All districts** or one district, and then
  optionally a local municipality.
- **Download PDF** saves the dashboard as it is shown, as an A4 report with the
  department logo, the figures date and who produced it. The PDF is made in the
  browser. It holds counts only, no names or ID numbers.

The dashboard needs the latest Apps Script deployed (Deploy > Manage
deployments > New version).

## Selection (HR)

Once applications have closed, HR selects the candidates on the **Selection**
screen (staff bar > **Selection**). There are **611 posts** at 119
institutions, from `docs/allocation per institution.csv`.

**Kept apart from the master list.** Selection never changes the Applications
tab. It uses three tabs of its own in the Sheet:

- **Allocations**: the posts per institution. It is filled in automatically the
  first time the Selection screen is opened. After that the tab is what counts,
  so the number of posts can be corrected there.
- **Selections**: the current status of each applicant HR has dealt with.
- **Selection History**: every change ever made, with who made it, when, and the
  reason. Nothing is ever removed from it.

**Who can do what.** Everyone signed in can see the Selection screen for their
own district (provincial users: all districts). Only users with **Selection
access** = `Yes` in the Users tab (a new column at the end) can change a status.
Set it for the HR officials; capturers keep it empty.

**The overview** lists each institution with its posts, how many applied for it
(people who chose it as their nearest facility), applicants per post, the share
of women and youth (18 to 35), people with a disability, and how many are
shortlisted, selected, on reserve and still open. **Download to Excel** gives the
same list. Facilities applicants chose that have no posts are listed below it.

**An institution** (press **Open**) lists its applicants with their age, gender,
disability, ward, qualification (flagged when it is not one of the advertised
qualifications, as with some imported lists) and documents. For each applicant
HR chooses a status and presses **Save**:

| Status | Meaning |
|---|---|
| Not reviewed | Nothing decided yet (the starting point) |
| Shortlisted | Meets the criteria, being considered |
| Selected | Gets one of the posts |
| Reserve | Next in line if a selected person declines |
| Not suitable | Does not meet the criteria (a reason is required) |
| Withdrawn | No longer available (a reason is required) |

The rules the system enforces:

- No more people can be **Selected** than the institution has posts.
- An applicant can be shortlisted, selected or on reserve at only **one**
  institution at a time. Clear the status there first to move them.
- **Applicants: Everyone living in the district** shows all applicants of the
  institution's district, not only those who chose it. Use it for institutions
  that were not on the application form, or that had too few applicants.
- **Download to Excel** on an institution gives its applicants with their status.

**Contract of employment.** Next to every **Selected** candidate there is a
**Contract** button. It opens the EPWP Contract of Employment in a new tab, with
the ECDoH logo on the left and the EPWP logo on the right, ready to print or save
as PDF (`assets/contract.js`):

- Employer details: Eastern Cape Department of Health, 040 608 1111,
  viwe.maconco@echealth.gov.za, 7th Floor, Dukumbana House, Independence Avenue,
  Bhisho, Private Bag X0038, Bhisho, 5605.
- Employee details from the system: name, surname, ID number, cellphone, sex,
  disability, physical address, highest qualification, local municipality and
  ward. Primary and other languages, other qualifications, grant and the
  employer's contact person are left to fill in by hand.
- Employment details: ECDoH EPWP General Worker Project, the institution as
  place of work, General Worker, duties as per advert, R4 500 per month. The
  start and finish dates are left blank.
- The special conditions, the acceptance block (signatures of employer, employee
  and two witnesses), and Appendix E (Conditions of Service) with an
  acknowledgement for the employee to sign. Every page has the candidate's name
  and reference, and boxes for both parties' initials.

Nothing is saved when a contract is opened: the page is made in the browser. If
the browser blocks it, allow pop-ups for the site.

**After the contract.** Under the Contract button of a Selected candidate, HR
clicks **Mark as sent**. That is where Selection ends: from then on the person is
followed on the **Appointed** tab (see below), and the Selection screen only shows
the stage with a link, *Open in Appointed*. Someone with a contract stage cannot
be taken off Selected until the stage is set back to *Not sent* on the Appointed
tab. The Excel download of an institution has the contract stage too.

**Institutions with fewer applications than posts.**

| Institution | Arrangement |
|---|---|
| Kuyasa CHC (Chris Hani, Enoch Mgijima) | Also draws applicants from **Cofimvaba Hosp**; applicants who chose Kuyasa get preference |
| Umlamli Hosp (Joe Gqabi, Walter Sisulu) | Also draws applicants from **Empilisweni Hospital**; applicants who chose Umlamli get preference |
| Wilhelm Stahl (Chris Hani, Enoch Mgijima) | Only 1 application received. 5 of its 6 posts moved to **Head Office** (Buffalo City), which now has 10; Wilhelm Stahl keeps 1. The total stays 611 |
| Flagstaff CHC (OR Tambo, Ingquza Hill) | 6 posts: 2 moved from **Mthatha Regional Hospital** (now 6) and 4 from **Nelson Mandela Academic Hospital** (now 6). The total stays 611 |

Preference is applied by the system: in the list, direct applicants come before
those drawn from the nearby facility (marked *Drawn to make up numbers*), and
someone drawn can only be shortlisted, put on reserve or selected once every
direct applicant has a status (for example Shortlisted or Not suitable). Under
*Applicants*, HR can show everyone, only the direct applicants or only those who
can be drawn. A drawn applicant who is already shortlisted at their own facility
shows as such and cannot be chosen twice. The overview, the audit PDF and the
Excel downloads show how many applied directly and how many were drawn. These
are set in the last two columns of `docs/allocation per institution.csv`
(*Aplication from* and *Note*) and in the Allocations tab.

**Phone numbers in the Selections tab.** The Selections tab (everyone given a
status) ends with **Cellphone** and **Alternative number**, taken from the
Applications tab. New decisions write them straight away. For the decisions made
before this version, they are filled in once, on the first request after it is
deployed, matched by reference number and checked against the ID number (a row
whose ID number does not match stays empty and is listed in the Corrections tab,
with a summary line). The institution's Excel download also ends with the
alternative number, and cellphone numbers keep their leading 0.

**Selector Dashboard (in the Sheet only).** For the supervisor of the selection
teams, the Sheet has a **Selector Dashboard** tab (not shown on the website). It
is rebuilt from the Selection History, Selections and Document Checks tabs with
**EPWP > Selector dashboard > Refresh now**, or every hour with *Refresh every
hour automatically* (switch off with *Stop the hourly refresh*; Google asks once
for permission to run it on a timer). It shows:

- **Summary cards:** selectors active (and active today), applicants engaged,
  actions (and in the last 7 days), status changes (and how many changed an
  earlier decision), documents checked, and selected / shortlisted / reserve now.
- **1. Each selector:** actions and share of all actions, applicants engaged,
  status changes split by Shortlisted, Selected, Reserve, Not suitable, Withdrawn
  and cleared, changed decisions, document checks, target reasons, the decisions
  that are currently theirs, applicants fully verified, institutions worked on,
  active days, actions per active day, last 7 days, today, busiest hour, first
  and last action, and a team total. The busiest selectors are shaded green; a
  last action more than 2 days ago turns orange.
- **2. Actions per day** for the last 14 days, per selector and for the team,
  shaded by how busy each day was (weekends greyed).
- **3. Each institution:** current shortlisted, selected, reserve, not suitable
  and withdrawn, number of actions, who worked on it and the last action.
- **Charts:** status changes and document checks per selector, and team actions
  per day.

Only counts and the selectors' names are shown, never applicants' details. The
tab is rebuilt each time, so do not type in it.

**Applicants already taken at another institution.** Where institutions share
applicants (for example Kuyasa CHC drawing from Cofimvaba Hosp), the summary
above an institution's list says who is already taken elsewhere, for example
"Already at another institution: 1 selected and 2 shortlisted at Cofimvaba Hosp",
with a **Show them** link that lists exactly those people (also *Already at
another institution* in the Status heading). Their rows are greyed and marked
"Already selected at Cofimvaba Hosp", and their status cannot be changed here:
"Cannot be chosen here: clear the status at Cofimvaba Hosp first".

**Corrections to the data.** Molteno Hosp (Inxuba Yethemba), Sterkstroom Hosp
(Enoch Mgijima) and Dordrecht Hosp (Emalahleni) are in Chris Hani District; the
facility list also had them under Joe Gqabi. Their posts (6 each) are now counted
in Chris Hani (119 posts at the time, 114 after the Wilhelm Stahl move above; Joe Gqabi 60; the total stays 611). On the first
request after this Apps Script version is deployed, the system moves, once:
applicants recorded in Joe Gqabi who live in one of those three municipalities
(or chose one of the three hospitals without a Joe Gqabi municipality) to Chris
Hani, and any status or target reason already given at the three hospitals.
Every changed cell is listed in the **Corrections** tab (old and new value) and
summed up in Selection History. Uploaded documents stay where they are in Drive;
their links do not change.

**Opening an institution.** In the Selection overview, the name of each
institution is a link: click it (or the *Open* button at the end of the row) to
open the list of its applicants.

**EPWP national targets.** The process must be fair, transparent and
auditable, and meet the national targets: **60% youth** (18 to 35), **55% women**
and **2% persons with disabilities**. The Selection screen measures them at
every level and stage:

- **Meters at the top** for the province (all districts) or the district:
  applications, shortlisted and selected, each against its target (the black
  line). Green means met, orange means below target. Under each meter: how many
  of the posts must go to that group, how many are selected so far, and how many
  more are needed among the open posts.
- **National targets per district** (provincial view): the shares among the
  applications, the shortlist and the selected for each district.
- **Per institution**: the *Targets* column shows the shortlist and the selected
  (Y youth, W women, D disability), and the institution's own page has the same
  meters. It warns when a target can no longer be met with the posts still open.
- **Selection ratio changed to 1:2 (29 November 2026).** Because time is short,
  HR now shortlists **2 people per post**. The 22 institutions that had already
  finished their 1:3 shortlist by the audit report of 29 November 2026 at 14:44
  stay at **1:3**: Greenville Hosp, Khotsong Hospital, Maluti CHC, Mt Ayliff Hosp,
  Tabankulu CHC, Tayler Bequest Matatiele Hospital (Alfred Nzo); Idutywa Village
  CHC, Komga Hosp, Madwaleni Hosp, Tower Hospital, Victoria Hospital, Willowvale
  CHC, Xhora CHC (Amathole); Bhisho Hospital (Buffalo City); Frontier Hospital
  (Chris Hani); Bambisana Hosp, Baziya CHC, Ngcwanguba CHC, Port St Johns CHC,
  Qumbu CHC, St Barnabas Hospital, St Elizabeth Hospital (OR Tambo). All the
  numbers below, the steps, the audit PDF (institutions at 1:3 are marked [1:3],
  and the change is listed under the controls) and the Excel downloads (a
  *Shortlist ratio* column) use each institution's own ratio. Province: 1 333 to
  shortlist instead of 1 833. The list is `KEEP_RATIO_3` in `index.html`.
- **How many to shortlist.** The selection ratio was **1:3** (see above): HR shortlisted
  3 people per post. The target percentages are taken of that shortlist, to the
  nearest whole person and at least 1. For example, 9 posts: 9 × 3 = **27**
  must be shortlisted, with 60% youth = 27 × 0.6 = 16.2, so **16**; 55% women =
  14.85, so **15**; 2% persons with disabilities = 0.54, so **1**. A district and
  the province add up their institutions. These numbers are shown:
  - in a box at the top of the targets (total and per group, with how many are on
    the shortlist and how many to go; orange until reached, green once reached);
  - as a *To shortlist* bar in each meter (for example "2 of 16");
  - on the *On the shortlist* card (for example "5 of 27");
  - in the overview's *Targets* column and the district table (Y 2/16, W 3/15,
    D 0/1);
  - in the audit PDF (*To shortlist* column) and the Excel download of the
    institutions.

  *On the shortlist* counts everyone still shortlisted, on reserve or selected,
  so selecting someone does not lower it.
- **Online and paper applications.** The shortlist is shared between the two
  channels in proportion to how the applications came in, so both are fairly
  represented. For example, 40 applications of which 30 online (75%) and 10 paper
  (25%), with 18 to shortlist: 18 × 75% = 13.5, so **14 from online** and the
  rest, **4 from paper** applications (the two always add up to the shortlist).
  Shown per institution in the overview (*Online / paper* column: number and
  percentage of each, how many to shortlist from each, and how many are on the
  shortlist), on the *Online / paper* card, in the box above the meters, in step 3
  of *How to shortlist* (with *Show online* / *Show paper* buttons in step 5), in
  the audit PDF and in the Excel download of the institutions. For a district or
  the province the percentages are of all its applications (an applicant shared
  by two institutions counts once), and the numbers to shortlist add up the
  institutions.
- **How to shortlist**: each institution's page lists the process step by step,
  with the numbers worked out for its posts and buttons that set the filters:
  1. Check the ward of the facility (*Choose the ward* goes to the Local
     municipality and Ward headings of the list).
  2. Check the candidates who applied from that ward.
  3. Know your selection target: 1:3 (posts × 3 = how many to shortlist).
  4. Calculate your targets using that number (60%, 55%, 2% of it).
  5. Filter your targeted percentages (*Show youth*, *Show women*, *Show persons
     with disabilities*, *Show everyone*).
  6. Now view the documents (*Show those not yet verified*).
  7. Shortlist (set the Status to Shortlisted).
- **Target group filter** in the *Applicant* heading of an institution's list
  (youth, women, persons with disabilities, also men and older than 35), and Youth / Woman / PwD tags next to each applicant, to help
  shortlist towards the targets.
- The Excel download of the institutions includes the counts and percentages.

**Reasons when a target is not met.** Where an institution's selected people
are below a target (or the target can no longer be met with the posts still
open), the meter on the institution's page shows *Reason the target is not met*
with a **Give a reason** button (for example "Not enough women applied"). The
reason is saved with who gave it and when, shown under the meter, marked in the
overview's Targets column, included in the Excel download, kept in the **Target
Reasons** tab and logged in Selection History.

When a selection would make the youth or women target unreachable at that
institution and no reason has been given yet, the system asks for the reason
before it saves the selection. Otherwise the targets guide HR; they do not block
a selection.

**Audit report (PDF).** For audit purposes the Selection screen makes a PDF of
the whole process, from posts and applications to selection, at every level:

- **Province or district**: *Audit report (PDF)* next to *Download to Excel* on
  the overview (provincial users: all districts, or the district they picked;
  district users: their district). It has the process at a glance (posts,
  applications online and paper, applicants per post, shortlisted, selected,
  reserve, not suitable, withdrawn, posts still open, documents verified), the
  national targets for applications, shortlist and selected with how many of the
  posts each group needs, the figures per district and per institution, every
  reason given for a target not met, and the controls the system applied.
- **Institution**: *Audit report (PDF)* on the institution's page. The same
  figures for that institution, plus every decision: reference, applicant, gender
  and age, target groups, how they applied, document checks, status and reason.

**Shortlisting criteria and process in every report.** So that the shortlisting
team can show how it reached its shortlist, every audit file includes the
criteria, how each is worked out, what is required, what has been achieved and
whether it is met, and the process followed (the 7 steps) and the controls:

| File | Where | What it includes |
|---|---|---|
| Audit report (PDF), institution | Institution page | Section *Shortlisting criteria and process*: shortlist in total (1:3), youth, women, persons with disabilities, from online and from paper applications, selection in total and per target, each with its working (for example "60% of 18 = 10.8, so 11"), required, achieved and status; then the 7 steps with the numbers for that institution |
| Audit report (PDF), district or province | Overview | The same, added up over the institutions; then *Shortlisting criteria per district* (province) and *per institution*: on the shortlist / required for each criterion, and which criteria are not met yet |
| Download to Excel, institution's applicants | Institution page | A first sheet **Criteria** (as in the PDF, plus which list and filters were downloaded); on the Applicants sheet, Yes/No columns for youth, woman and person with a disability |
| Download to Excel, institutions | Overview | A first sheet **Criteria** for the district or province; on the Institutions sheet, on the shortlist (total, youth, women, disability) and *Shortlist criteria* (Met, or what is short); for the province a **Districts** sheet with the criteria per district and the total |

"Achieved" for the shortlist counts everyone shortlisted, on reserve or selected;
for selection, everyone selected. In the institution's files the achieved numbers
are read fresh from the decisions when the file is made.

**People who worked on the selection.** Every audit report (institution, district
and province) has a section listing each person who changed a status or checked
documents, from the Selection History: name, username, access, applicants dealt
with, how many times they set Shortlisted, Selected, Reserve, Not suitable and
Withdrawn, document checks, and their first and last action. The district and
province reports also list the hospitals each person worked on, with the number
of actions at each.

The audit reports (institution, district and province) carry the department logo at the top left and the Coega Development Corporation logo (`assets/coega-logo.png`) at the top right, at the same height.

The PDF is made in the browser from the figures on screen, with the department
logo, the date of the figures and who produced it. The full history of every
change stays in the Selection History tab of the Sheet.

**One ward at a time.** In View applications and in an institution's list on
the Selection screen, *Local municipality* and *Ward* are separate columns, and
their headings are drop-down filters listing the municipalities and wards that
occur in the list (with how many applicants each). Ward numbers repeat across
municipalities, so the ward filter works within the chosen municipality (in an
institution with applicants from one municipality only, the wards are offered
straight away). "03", "3" and "Ward 3" count as the same ward. Download to Excel
follows the filter.

**A filter in every column.** In an institution's list on the Selection screen,
every column heading has its own filter, and they can be combined:

| Column | Filter |
|---|---|
| Reference | Online or paper application |
| Applicant | Youth (18 to 35), older than 35, women, men, persons with disabilities |
| ID number, Cellphone | Type part of the number (the list updates when you stop typing or press Enter; `082...` and `+27 82...` both work) |
| Local municipality, Ward | One municipality, then one ward |
| Home address | Type part of the address, e.g. a street, village or zone (capitals and extra spaces do not matter). *Search* also looks in the address |
| Applied for | One facility (with how many applicants each) |
| Qualification | One qualification, or *Not an advertised qualification* |
| Documents | Not yet verified, both verified, a document is missing |
| Status | Not reviewed, Shortlisted, Selected, Reserve, Not suitable, Withdrawn, or a status at another institution |

A heading with a filter in use is outlined in yellow. **Clear filters** (next to
*Show*) clears the search and every column filter. *Download to Excel* follows
all the filters.

**Scrollbar on top.** The Selection tables are wider than most screens, so they
have a second horizontal scrollbar above the table, kept in step with the one at
the bottom. It only appears when the table does not fit.

**Checking the documents (online and paper alike).** Paper applicants'
documents are not in the system; they stay in the paper file at the HR office.
So every applicant is checked the same way, in the **Documents** column of an
institution's list:

- **ID document** and **Proof of results**: *Verified*, *Missing* or *Not
  checked*, with a note (for example "Certified copies seen at Komani HR
  office"). For online applicants HR opens the uploaded files; for paper
  applicants HR checks the paper file.
- Nobody can be **Selected** until both documents are *Verified*. A selected
  applicant's documents cannot be changed to *Missing*; change the status first.
- **Paper files to pull** downloads the paper applicants who are shortlisted,
  on reserve or selected at that institution, with where and when their form was
  handed in, so the files can be fetched before the check.
- The **Documents** filter shows who is not yet verified, verified, or missing
  a document; the **Documents verified** figure shows how many of the
  shortlisted, reserve and selected applicants are fully checked.
- Every check is saved in the **Document Checks** tab and logged in
  **Selection History** (who, when, what changed).

Originals or certified copies should still be seen at appointment for everyone:
an uploaded photo can be unclear or false too.

**Institutions that were not on the application form.** Nobody could choose
them, so the allocation list names a nearby facility for each (the last column,
*Application from*). The Selection screen shows "Will take applications from
...", and the institution's applicants are the people who chose that facility:

| Institution | Takes applications from |
|---|---|
| Cecilia Makiwane | Nkqubela Hospital |
| Frere Hospital | Empilweni Gompo CHC |
| Dora Nginza Hospital | New Brighton CHC |
| Elizabeth Donkin Hospital | Gqebera CHC |
| Livingstone Hospital | Korsten CHC |
| PE Provincial Hospital | Central CHC |
| Mthatha Regional Hospital | Ngangelizwe CHC |
| Nelson Mandela Academic Hospital | Ngangelizwe CHC |
| Fort England Hospital | Settlers Hospital |
| Mjanyana Hospital | All Saints Hospital |

**Shared applicants.** These applicants are also the applicants of the nearby
facility itself (and Mthatha Regional and Nelson Mandela Academic share
Ngangelizwe CHC). The overview says "Shares applicants with ...". In the list,
anyone who already has a status at another institution is marked, for example
**Already selected at Ngangelizwe CHC**, and cannot be shortlisted, selected or
put on reserve a second time until that status is cleared. The *Applications*
total counts each person once.

If the allocation list changes, update the CSV and run
`python tools/build_allocations.py`, then paste the new Code.gs into Apps Script
and deploy a new version. The first time the Selection screen is opened after
that, the **Allocations** tab is replaced with the new list; the old tab is kept,
renamed "Allocations (replaced <date>)". Statuses already given stay. The script
stops if the posts do not add up to 611.

### Reserved posts (now allocated)

Two lines of the original allocation list were duplicates (Taylor Bequest
Matatiele Hospital, Alfred Nzo, 6 posts; Emplisweni Hospital, Joe Gqabi,
6 posts). Their 12 posts were reserved and have since been allocated to Sarah
Baartman District: Sundays Valley Hospital, SAWAS Hospital (Jansenville),
Aberdeen Hospital and Joubertina CHC, 3 posts each. The record is kept in
`docs/reserved posts.csv`; nothing is reserved any more, so the Selection screen
no longer shows the reserved section.

## Importing a list captured elsewhere (Import tab)

When an office has captured applications in its own Excel list, the
administrator can bring them into Applications from the Sheet, so they get
reference numbers and are checked like any other application.

1. **Get the list into the Sheet without Excel spoiling the numbers.** In the
   Sheet choose **File > Import > Upload**, pick the office's **.xlsx** file
   (not a .csv: a CSV saved by Excel has ID numbers cut short, for example
   `9,41019E+12`, and they cannot be recovered), and choose **Insert new
   sheet(s)**. Then copy the rows, headings included, into the **Import**
   tab (**EPWP > Import a list > 1. Open the Import tab** creates it).
2. **EPWP > Import a list > 2. Check the list.** This changes nothing in
   Applications. It fills in the result columns at the right of the Import tab:
   *Import status* (Ready, Rejected or Duplicate), the ID number and cellphone
   number as they will be saved, the district, local municipality and facility,
   and *Notes* explaining every change or problem.
3. Fix rows in the list if needed and check again.
4. **EPWP > Import a list > 3. Import the ready rows into Applications.** You are
   asked for the date the paper applications were received (unless the list has
   a *Date Received* column). Each ready row gets a reference number, shown in
   the Import tab, and becomes *Imported*. Running it again never adds a row
   twice.
5. When done, **EPWP > Import a list > Clear the Import tab for a new list**.

Every check and import rewrites the **Import Report** tab, for verification:
a summary (rows, valid ID numbers, rejected, repeated, already correct,
institution changed, new), the effect per institution (applicants gained, lost
and new, with youth, women and persons with disabilities among those coming
in), and every row changed, added, rejected or left out, with the reason. A
check says "Check only (nothing changed yet)" at the top.

Columns are recognised by their heading (Name, Surname, Identity No., Age,
Gender, Contact No., Disability, Address, District, Municipality or Local
Municipality, Institution, Ward, Qualification, Qualification Attached, ...);
other columns are ignored. The rules:

- **Cellphone numbers** with 9 digits get their leading 0 back.
- **ID numbers** with 11 or 12 digits (people born 2000 to 2009, whose leading
  0 Excel dropped) get the 0 back, but only if the result is a valid ID and the
  age in the list agrees with the date of birth in the ID.
- **Invalid ID numbers** (wrong length, wrong check digit or date) are
  rejected, as is anyone outside the age range 18 to 45.
- **Duplicates** are left out: an ID number repeated in the same list (the
  first row counts).
- **Already in Applications** (online or captured), matched by ID number: the
  person is not added again. If their institution in Applications is blank or
  different from the list, the list wins: *Check* marks the row *Change
  institution*, and *Import* changes only the institution (nearest facility),
  nothing else, marking the row *Institution changed*. Each change is logged in
  the **Corrections** tab (old and new institution). The Selection screen
  counts, targets and shortlist figures follow at once. If the list has the
  same institution, or none, the row is a *Duplicate* and nothing changes. An
  institution with no posts on the allocation list is not used (the row is
  *Rejected*). Someone who already has a status (shortlisted, selected,
  reserve) at the old institution keeps it there; the report lists them to
  review.
- **Gender** F/M becomes Female/Male. When the gender is blank, not
  recognised, or the list has no Gender column, it is taken from the ID number
  (digits 7 to 10: 0000-4999 is female, 5000-9999 is male) and this is noted.
  A gender that does not match the ID number is noted.
- **District and local municipality:** the district comes from a District or
  Municipality column (for example "CHRIS HANI"). The local municipality comes
  from a municipality column when it holds one (for example "EMALAHLENI"),
  otherwise from the institution's place on the facility list.
- **Qualification** is kept as captured, tidied up (for example "GRADE 12"
  becomes "Grade 12"). It is not checked against the qualifications on the
  online form, and the online form is not changed.

Imported rows are saved as *Captured* applications ("Imported by
<administrator>"), so district users see them, and an imported person who
then tries to apply online is told they are already captured, with their
reference number.

## Appointed

The **Appointed** tab follows the people who were Selected from their contract
onwards: contract sent, contract signed, signed contract received back,
appointed, supporting documents (bank confirmation) and attendance registers.
District users see their own district, provincial users every district.

- **The list** shows everyone with a contract. Each person has the date of every
  step from the application onwards (point at a step to see who did it), the
  **Original contract** (filled in, to print), the contract stage and the
  documents. Search by name, ID number, reference or cellphone, or use **Show**
  to find, for example, people whose contract was not sent yet, was not received
  back, or who have no proof of bank account.
- **Contract stage:** *Not sent*, *Contract sent*, *Contract signed*,
  *Appointed*. Only users with selection access can change it. It is kept in the
  **Contracts** tab, and every change is in the Selection History. The system
  never marks anyone Appointed by itself: an uploaded contract only shows as
  received back.
- **The cards** count each step out of the number selected, for the district and
  institution chosen. *Contract sent* includes those who have since signed or
  been appointed.
- **Bulk download** (users with selection access): choose a district, and an
  institution if only its contracts are needed. Every contract that was *not sent
  yet* is saved in one ZIP file named after the district (for example *Chris Hani
  District.zip*), as a PDF per person in a folder per institution. Once the ZIP is
  made, those people are marked **Contract sent**, the cards change, and each one is
  logged in the Selection History with the reason *Bulk download*. When nothing is
  waiting to be sent, the button offers the contracts still waiting for signature
  again, without changing anything. The files hold ID numbers and home addresses,
  so send them only to the district office.
  Each institution folder also holds, for *everybody* selected there (also when
  their contract was sent earlier):
  - *2. Bank forms*: Coega's "Information For Employee Wages" per person, with the
    name, ID number and address filled in.
  - *3. Payroll spreadsheet*: the SBFS onboarding sheet, one per institution, with
    the same columns as the SBFS template. What the application knows is filled in;
    the institution completes the yellow cells. The *Guide* sheet explains each column.
  - *READ FIRST - Instructions.pdf*: what to complete and return (also at the top of
    the ZIP for the district office).

  The texts, columns and layout of these three are in `assets/pack.js`. A blank copy of the
  instructions is in `docs/EPWP_Appointment_Pack_Instructions.pdf`.
- **Download to Excel:** one line per person on the list with the date and name
  behind every step, and a second sheet with the totals per institution.
- **Audit report, A to Z (PDF):** the full audit report for the district or
  institution chosen, with a section that lists every selected person step by step.

## Employee documents (signed contracts, bank details, attendance registers)

Department of Health staff upload the documents of the people who were chosen;
Coega downloads them from Google Drive. On the **Appointed** tab every person has
an **Employee documents** box. (If the contract is not marked as sent yet, choose
*Everyone selected* under Show.) Click **Upload document**, choose the folder, choose one or more PDFs or photos (up to 10 MB each) and click **Upload**.

The files go to the Drive folder **EPWP Employee Documents**, next to the Sheet:

1. **1. Signed Contracts**
2. **2. Supporting Documents**: bank account confirmation, bank statement, other
3. **3. Attendance Registers**: signed timesheets, per month

Each has sub-folders per district and institution. Files are named
`<name>_<reference>_<document>_<month or kind>_<number>.pdf`.

**Giving Department users access.** They request an account as usual. In the
Users tab, approve them and set **Upload access** (last column) to `Yes`. They
can then upload and open these documents for their own district (provincial
users: all districts), but cannot change a status or a contract stage. Users
with Selection access can upload too. Nobody else sees the documents.

**Giving Coega access.** In the Sheet choose **EPWP > Open employee documents
folders**. Open each folder, choose **Share**, and add each Coega official by
email address as **Viewer**. Keep General access on **Restricted**: the files
hold ID numbers and bank details.

Every upload is listed in the **Employee Documents** tab (who, when, link), and
every document opened on the website is logged in **Document Views**. Downloads
straight from Drive are not in that log.

**Counts.** The cards on the Appointed tab count signed contracts received back,
supporting documents and attendance registers; the audit reports and the Excel
download have them too. An upload does not change the contract stage: the
Appointed card shows how many contracts were received back from people who are
not yet marked Appointed.

To remove a wrong upload, delete the file in Drive and its row in the Employee
Documents tab.

## Finding the supporting documents

**On the website (staff).** Signed-in staff click **ID** or **Results** in View
applications or on the Selection screen. The Apps Script reads the file from
Drive as the Sheet owner and opens it in a new tab, so staff do **not** need
access to the Drive folder and the owner never has to share each file. The usual
access rule applies (district staff: their own district's applicants, or
applicants of an institution in their district). Every document opened is
logged in the **Document Views** tab (who, when, which applicant and document).
The Drive folder itself stays private. Links in the Excel downloads still point
straight to Drive and only open for people the folder has been shared with.


Applicants upload two documents: a copy of their ID and their proof of results
(school results or qualification certificate).

- **From the Sheet:** the last two columns of each row, "ID Document (link)"
  and "Proof of Results (link)", open that applicant's files.
- **From the menu:** in the Sheet choose **EPWP > Open supporting documents
  folder**.
- **In Google Drive:** the folder "EPWP Applications - Supporting Documents"
  sits next to the Sheet and has one sub-folder per district. Files are named
  `<reference>_<surname>_<name>_ID.jpg` and `..._Results.pdf`, so searching
  Drive for a reference number or surname finds them.

Reference numbers look like `EPWP-20261117-1432-000123`: the date and time
(South African time) the application was received, then a running number.

## Updating the district / municipality / hospital lists

Edit `docs/EC_EPWP.csv`, then run `python tools/build_units.py` and push. The
script also updates the list inside `apps-script/Code.gs` used by the Import
tab, so paste the new Code.gs into Apps Script as well.

## Speed

With tens of thousands of applications, reading the Sheet is the slow part, so
the Apps Script:

- reads only the columns a screen needs (for example 8 of the 35 for the
  Selection overview), not the whole Applications tab;
- works out each facility's institution once per facility, not once per row;
- counts the applications once and keeps the result in a hidden tab, *Application
  Figures*. Statuses, document checks, contracts and uploads do not touch it, so
  Selection and Appointed open without counting the applications again. They are
  only recounted when an application is added or changed, or an institution list
  changes. The tab can be deleted: it is made again on the next load;
- keeps the computed Selection overview and Dashboard figures for up to 30
  minutes. Any change (a status, a document check, a target reason, a captured
  or imported application, or an edit typed into the Sheet) gives the data a new
  version, so the next load recalculates and the figures are never out of date.
  The first load after an application was added or changed is the slow one.

## Looking after the data

The Sheet and the Drive folder hold ID numbers, copies of ID documents and
other personal information. Keep them shared only
with the officials who need it; the website never needs the Sheet to be shared,
because the script runs as the Sheet owner.
