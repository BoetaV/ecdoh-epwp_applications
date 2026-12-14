/*
 * EPWP contract of employment for a selected candidate.
 *
 * EPWPContract.open(candidate, institution) opens the contract in a new tab,
 * filled in with the employer details below and the candidate's details from
 * the system, ready to print or save as PDF. The text follows the EPWP
 * Contract of Employment and its Appendix E (Conditions of Service).
 * EPWPContract.draw() draws the same contract into a PDF, for the bulk download.
 * Nothing is saved: the page is made in the browser from what is on screen.
 */
(function () {
  'use strict';

  var EMPLOYER = {
    name: 'Eastern Cape Department of Health',
    telephone: '040 608 1111',
    email: 'viwe.maconco@echealth.gov.za',
    address: '7th Floor, Dukumbana House, Independence Avenue, Bhisho<br>Private Bag X0038, Bhisho, 5605'
  };
  var JOB = {
    project: 'ECDoH EPWP General Worker Project',
    title: 'General Worker',
    duties: 'As per advert',
    wage: 'R4 500 per month'
  };

  // Page 1, shared by the page on screen (build) and the PDF (draw).
  var INTRO = 'This contract must be read in conjunction with the standard terms and conditions of employment on EPWP attached herein.';
  var SPECIAL = {
    text: 'You must be aware that this employment contract is a limited term contract and not a permanent job. ' +
      'This employment contract may be terminated for any one of the following reasons:',
    points: ['The contractor does not get additional contracts from the EPWP.',
      'Funding for the programme in your area comes to an end.',
      'Underperformance: first offence – final written warning. Second offence – dismissal.',
      'You have worked a maximum of 24 months within a 60 month cycle.']
  };
  var PAYMENT = ['You will be paid a fixed amount stipulated above for completing a fixed amount of work.',
    'The amount of work required for the agreed rate of pay will vary from task to task. You will be informed at the beginning of each task or group of tasks how much work you are expected to complete per day.',
    'You will only be paid for work completed.',
    'Payment during classroom training shall be R ________ /day'];
  var PPE = ['Personal Protective Clothing', ' will be supplied to the employee by the employer depending on the work to be performed, ' +
    'and will remain the property of the employee provided that the employee has worked for at least 3 months.'];

  // Appendix E - Conditions of Service: [heading, [clauses]]. A clause is
  // [number, text] or [number, text, [sub-items]]; sub-items are [label, text].
  var CONDITIONS = [
    ['1. Introduction', [
      ['1.1.', 'This document contains the standard terms and conditions for workers employed in elementary occupations on an Expanded Public Works Programme (EPWP). These terms and conditions do NOT apply to persons employed in the supervision and management of a SPWP.'],
      ['1.2.', 'In this document –', [
        ['a)', '“department” means any department of the State, implementing agent or contractor;'],
        ['b)', '“employer” means any department, implementing agency or contractor that hires workers to work in elementary occupations on an EPWP;'],
        ['c)', '“worker” means any person working in an elementary occupation on an EPWP;'],
        ['d)', '“elementary occupation” means any occupation involving unskilled or semi-skilled work;'],
        ['e)', '“management” means any person employed by a department or implementing agency to administer or execute an EPWP;'],
        ['f)', '“task” means a fixed quantity of work;'],
        ['g)', '“task-based work” means work in which a worker is paid a fixed rate for performing a task;'],
        ['h)', '“task-rated worker” means a worker paid on the basis of the number of tasks completed;'],
        ['i)', '“time-rated worker” means a worker paid on the basis of the length of time worked.']]]
    ]],
    ['2. Terms of Work', [
      ['2.1.', 'Workers on an EPWP are employed on a temporary basis or contract basis.'],
      ['2.2.', 'A worker may NOT be employed for longer than 24 months in any five-year cycle on an EPWP.'],
      ['2.3.', 'Employment on an EPWP does not qualify as employment as a contributor for the purposes of the Unemployment Insurance Act 30 of 1966.']
    ]],
    ['3. Normal Hours of Work', [
      ['3.1.', 'An employer may not set tasks or hours of work that require a worker to work –', [
        ['a)', 'more than forty hours in any week'],
        ['i.', 'on more than five days in any week; and'],
        ['ii.', 'for more than eight hours on any day.']]],
      ['3.2.', 'An employer and worker may agree that a worker will work four days per week. The worker may then work up to ten hours per day.'],
      ['3.3.', 'A task-rated worker may not work more than a total of 55 hours in any week to complete the tasks allocated (based on a 40-hour week) to that worker.']
    ]],
    ['4. Meal Breaks', [
      ['4.1.', 'A worker may not work for more than five hours without taking a meal break of at least thirty minutes duration.'],
      ['4.2.', 'An employer and worker may agree on longer meal breaks.'],
      ['4.3.', 'A worker may not work during a meal break. However, an employer may require a worker to perform duties during a meal break if those duties cannot be left unattended and cannot be performed by another worker. An employer must take reasonable steps to ensure that a worker is relieved of his or her duties during the meal break.'],
      ['4.4.', 'A worker is not entitled to payment for the period of a meal break. However, a worker who is paid on the basis of time worked must be paid if the worker is required to work or to be available for work during the meal break.']
    ]],
    ['5. Special Conditions for Security Guards', [
      ['5.1.', 'A security guard may work up to 55 hours per week and up to eleven hours per day.'],
      ['5.2.', 'A security guard who works more than ten hours per day must have a meal break of at least one hour or two breaks of at least 30 minutes each.']
    ]],
    ['6. Daily Rest Period', [
      ['', 'Every worker is entitled to a daily rest period of at least twelve consecutive hours. The daily rest period is measured from the time the worker ends work on one day until the time the worker starts work on the next day.']
    ]],
    ['7. Weekly Rest Period', [
      ['', 'Every worker must have two days off every week. A worker may only work on their day off to perform work which must be done without delay and cannot be performed by workers during their ordinary hours of work (“emergency work”).']
    ]],
    ['8. Work on Sundays and Public Holidays', [
      ['8.1.', 'A worker may only work on a Sunday or public holiday to perform emergency or security work.'],
      ['8.2.', 'Work on Sundays is paid at the ordinary rate of pay.'],
      ['8.3.', 'A task-rated worker who works on a public holiday must be paid –', [
        ['a)', 'the worker’s daily task rate, if the worker works for less than four hours;'],
        ['b)', 'double the worker’s daily task rate, if the worker works for more than four hours.']]],
      ['8.4.', 'A time-rated worker who works on a public holiday must be paid –', [
        ['a)', 'the worker’s daily rate of pay, if the worker works for less than four hours on the public holiday;'],
        ['b)', 'double the worker’s daily rate of pay, if the worker works for more than four hours on the public holiday.']]]
    ]],
    ['9. Sick Leave', [
      ['9.1.', 'Only workers who work more than 24 hours per month have the right to claim sick-pay in terms of this clause.'],
      ['9.2.', 'A worker who is unable to work on account of illness or injury is entitled to claim one day’s paid sick leave for every full month that the worker has worked in terms of a contract.'],
      ['9.3.', 'A worker may accumulate a maximum of twelve days’ sick leave in a year.'],
      ['9.4.', 'Accumulated sick-leave may not be transferred from one contract to another contract.'],
      ['9.5.', 'An employer must pay a task-rated worker the worker’s daily task rate for a day’s sick leave.'],
      ['9.6.', 'An employer must pay a time-rated worker the worker’s daily rate of pay for a day’s sick leave.'],
      ['9.7.', 'An employer must pay a worker sick pay on the worker’s usual payday.'],
      ['9.8.', 'Before paying sick-pay, an employer may require a worker to produce a certificate stating that the worker was unable to work on account of sickness or injury if the worker is –', [
        ['a)', 'absent from work for more than two consecutive days; or'],
        ['b)', 'absent from work on more than two occasions in any eight-week period.']]],
      ['9.9.', 'A medical certificate must be issued and signed by a medical practitioner, a qualified nurse or a clinic staff member authorised to issue medical certificates indicating the duration and reason for incapacity.'],
      ['9.10.', 'A worker is not entitled to paid sick-leave for a work-related injury or occupational disease for which the worker can claim compensation under the Compensation for Occupational Injuries and Diseases Act.']
    ]],
    ['10. Maternity Leave', [
      ['10.1.', 'A worker may take up to four consecutive months’ unpaid maternity leave.'],
      ['10.2.', 'A worker is not entitled to any payment or employment-related benefits during maternity leave.'],
      ['10.3.', 'A worker must give her employer reasonable notice of when she will start maternity leave and when she will return to work.'],
      ['10.4.', 'A worker is not required to take the full period of maternity leave. However, a worker may not work for four weeks before the expected date of birth of her child or for six weeks after the birth of her child, unless a medical practitioner, midwife or qualified nurse certifies that she is fit to do so.'],
      ['10.5.', 'A worker may begin maternity leave –', [
        ['a)', 'four weeks before the expected date of birth; or'],
        ['b)', 'on an earlier date –'],
        ['i.', 'if a medical practitioner, midwife or certified nurse certifies that it is necessary for the health of the worker or that of her unborn child; or'],
        ['ii.', 'if agreed to between employer and worker; or'],
        ['iii.', 'on a later date, if a medical practitioner, midwife or certified nurse has certified that the worker is able to continue to work without endangering her health.']]],
      ['10.6.', 'A worker who has a miscarriage during the third trimester of pregnancy or bears a stillborn child may take maternity leave for up to six weeks after the miscarriage or stillbirth.'],
      ['10.7.', 'A worker who returns to work after maternity leave, has the right to start a new cycle of twenty-four months employment, unless the EPWP on which she was employed has ended.']
    ]],
    ['11. Family responsibility leave', [
      ['11.1.', 'Workers, who work for at least four days per week, are entitled to three days paid family responsibility leave each year in the following circumstances –', [
        ['a)', 'when the employee’s child is born;'],
        ['b)', 'when the employee’s child is sick;'],
        ['c)', 'in the event of a death of –'],
        ['i.', 'the employee’s spouse or life partner;'],
        ['ii.', 'the employee’s parent, adoptive parent, grandparent, child, adopted child, grandchild or sibling.']]]
    ]],
    ['12. Statement of Conditions', [
      ['12.1.', 'An employer must give a worker a statement containing the following details at the start of employment –', [
        ['a)', 'the employer’s name and address and the name of the EPWP;'],
        ['b)', 'the tasks or job that the worker is to perform; and'],
        ['c)', 'the period for which the worker is hired or, if this is not certain, the expected duration of the contract;'],
        ['d)', 'the worker’s rate of pay and how this is to be calculated;'],
        ['e)', 'the training that the worker will receive during the EPWP.']]],
      ['12.2.', 'An employer must ensure that these terms are explained in a suitable language to any employee who is unable to read the statement.'],
      ['12.3.', 'An employer must supply each worker with a copy of these conditions of employment.']
    ]],
    ['13. Keeping Records', [
      ['13.1.', 'Every employer must keep a written record of at least the following –', [
        ['a)', 'the worker’s name and position;'],
        ['b)', 'a copy of an acceptable worker Identification;'],
        ['c)', 'in the case of a task-rated worker, the number of tasks completed by the worker;'],
        ['d)', 'in the case of a time-rated worker, the time worked by the worker;'],
        ['e)', 'payments made to each worker.']]],
      ['13.2.', 'The employer must keep this record for a period of at least three years after the completion of the EPWP.']
    ]],
    ['14. Payment', [
      ['14.1.', 'An employer must pay all wages at least monthly in cash or by cheque or into a bank account.'],
      ['14.2.', 'A worker may not be paid less than the rate stipulated in the Ministerial Determination for EPWP and as revised annually on 1 November.'],
      ['14.3.', 'A task-rated worker will only be paid for tasks that have been completed.'],
      ['14.4.', 'An employer must pay a task-rated worker within five weeks of the work being completed and the work having been approved by the manager or the contractor having submitted an invoice to the employer.'],
      ['14.5.', 'A time-rated worker will be paid at the end of each month.'],
      ['14.6.', 'Payment must be made in cash, by cheque or by direct deposit into a bank account designated by the worker.'],
      ['14.7.', 'Payment in cash or by cheque must take place –', [
        ['a)', 'at the workplace or at a place agreed to by the worker;'],
        ['b)', 'during the worker’s working hours or within fifteen minutes of the start or finish of work;'],
        ['c)', 'in a sealed envelope which becomes the property of the worker.']]],
      ['14.8.', 'An employer must give a worker the following information in writing –', [
        ['a)', 'the period for which payment is made;'],
        ['b)', 'the numbers of tasks completed or hours worked;'],
        ['c)', 'the worker’s earnings;'],
        ['d)', 'any money deducted from the payment;'],
        ['e)', 'the actual amount paid to the worker.']]],
      ['14.9.', 'If the worker is paid in cash or by cheque, this information must be recorded on the envelope and the worker must acknowledge receipt of payment by signing for it.'],
      ['14.10.', 'If a worker’s employment is terminated, the employer must pay all monies owing to that worker within one month of the termination of employment.']
    ]],
    ['15. Deductions', [
      ['15.1.', 'An employer may not deduct money from a worker’s payment unless the deduction is required in terms of a law.'],
      ['15.2.', 'An employer must deduct and pay to the SA Revenue Services any income tax that the worker is required to pay.'],
      ['15.3.', 'An employer who deducts money from a worker’s pay for payment to another person must pay the money to that person within the time period and other requirements specified in the agreement law, court order or arbitration award concerned.'],
      ['15.4.', 'An employer may not require or allow a worker to –', [
        ['a)', 'repay any payment except an overpayment previously made by the employer by mistake;'],
        ['b)', 'state that the worker received a greater amount of money than the employer actually paid to the worker; or'],
        ['c)', 'pay the employer or any other person for having been employed.']]]
    ]],
    ['16. Health and Safety', [
      ['16.1.', 'Employers must take all reasonable steps to ensure that the working environment is healthy and safe.'],
      ['16.2.', 'A worker must –', [
        ['a)', 'work in a way that does not endanger his/her health and safety or that of any other person;'],
        ['b)', 'obey any health and safety instruction;'],
        ['c)', 'obey all health and safety rules of the EPWP;'],
        ['d)', 'use any personal protective equipment or clothing issued by the employer;'],
        ['e)', 'report any accident, near-miss incident or dangerous behaviour by another person to their employer or manager.']]]
    ]],
    ['17. Compensation for Injuries and Diseases', [
      ['17.1.', 'It is the responsibility of the employers (other than a contractor) to arrange for all persons employed on an EPWP to be covered in terms of the Compensation for Occupational Injuries and Diseases Act, 130 of 1993.'],
      ['17.2.', 'A worker must report any work-related injury or occupational disease to their employer or manager.'],
      ['17.3.', 'The employer must report the accident or disease to the Compensation Commissioner.'],
      ['17.4.', 'An employer must pay a worker who is unable to work because of an injury caused by an accident at work 75% of their earnings for up to three months. The employer will be refunded this amount by the Compensation Commissioner. This does NOT apply to injuries caused by accidents outside the workplace such as road accidents or accidents at home.']
    ]],
    ['18. Termination', [
      ['18.1.', 'The employer may terminate the employment of a worker for good cause after following a fair procedure.'],
      ['18.2.', 'A worker will not receive severance pay on termination.'],
      ['18.3.', 'A worker is not required to give notice to terminate employment. However, a worker who wishes to resign should advise the employer in advance to allow the employer to find a replacement.'],
      ['18.4.', 'A worker who is absent for more than three consecutive days without informing the employer of an intention to return to work will have terminated the contract. However, the worker may be re-engaged if a position becomes available for the balance of the 24-month period.'],
      ['18.5.', 'A worker who does not attend required training events, without good reason, will have terminated the contract. However, the worker may be re-engaged if a position becomes available for the balance of the 24-month period.']
    ]],
    ['19. Certificate of Service', [
      ['19.1.', 'On termination of employment, a worker is entitled to a certificate stating –', [
        ['a)', 'the worker’s full name;'],
        ['b)', 'the name and address of the employer;'],
        ['c)', 'the EPWP on which the worker worked;'],
        ['d)', 'the work performed by the worker;'],
        ['e)', 'any training received by the worker as part of the EPWP;'],
        ['f)', 'the period for which the worker worked on the EPWP;'],
        ['g)', 'any other information agreed on by the employer and worker.']]],
      ['', 'Either party can terminate this agreement with four weeks written notice. In the case where an employee is illiterate notice may be given by that employee verbally.']
    ]]
  ];

  function esc(v) {
    return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function box(on) { return '<span class="cb">' + (on ? '&#10003;' : '') + '</span>'; }
  function val(v) { return v ? esc(v) : '<span class="blank"></span>'; }

  function points(list) { return '<ol type="a">' + list.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>'; }

  function conditionsHtml() {
    return CONDITIONS.map(function (sec) {
      return '<section class="cl"><h3>' + esc(sec[0]) + '</h3>' + sec[1].map(function (c) {
        var subs = c[2] ? '<ol class="sub">' + c[2].map(function (s) {
          return '<li><span class="n">' + esc(s[0]) + '</span>' + esc(s[1]) + '</li>';
        }).join('') + '</ol>' : '';
        return '<div class="clause">' + (c[0] ? '<span class="n">' + esc(c[0]) + '</span>' : '') +
          '<div>' + esc(c[1]) + subs + '</div></div>';
      }).join('') + '</section>';
    }).join('');
  }

  function build(c, inst, base) {
    var url = function (p) { return new URL(p, base).href; };
    var female = c.gender === 'Female', male = c.gender === 'Male';
    var fullName = (c.name || '') + ' ' + (c.surname || '');
    var place = inst ? inst.name + (inst.district ? ', ' + inst.district : '') : '';
    // Repeats at the foot of every printed page: whose contract, and boxes for both parties' initials.
    var foot = '<tfoot><tr><td><div class="initials"><span class="who">' + esc(fullName) + ' · ' + esc(c.ref) + '</span>' +
      '<span class="ib">Employer</span><span class="ib">Employee</span></div></td></tr></tfoot>';
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
      '<title>EPWP contract - ' + esc(fullName) + ' (' + esc(c.ref) + ')</title>' +
      '<style>' + CSS + '</style></head><body>' +
      '<div class="toolbar"><button type="button" onclick="window.print()">Print or save as PDF</button>' +
      '<span>Check the details, then print two copies: one for the employee, one for the file. ' +
      'Each page is initialled by the employer and the employee.</span></div>' +
      '<main class="page first"><table class="frame">' + foot + '<tbody><tr><td>' +
      '<header class="logos"><img src="' + url('assets/ecdoh-logo.png') + '" alt="Province of the Eastern Cape, Health" class="ecdoh">' +
      '<img src="' + url('assets/epwp-logo.png') + '" alt="Expanded Public Works Programme" class="epwp"></header>' +
      '<p class="intro">' + esc(INTRO) + '</p>' +
      '<h1>EPWP CONTRACT OF EMPLOYMENT <span>between</span></h1>' +

      '<h2>Employer Details</h2>' +
      '<table class="grid"><colgroup><col class="l"><col><col class="l"><col></colgroup>' +
      '<tr><th>Name</th><td>' + esc(EMPLOYER.name) + '</td><th rowspan="4">Address</th><td rowspan="4">' + EMPLOYER.address + '</td></tr>' +
      '<tr><th>Telephone</th><td>' + esc(EMPLOYER.telephone) + '</td></tr>' +
      '<tr><th>Email</th><td>' + esc(EMPLOYER.email) + '</td></tr>' +
      '<tr><th>Contact</th><td>' + val('') + '</td></tr></table>' +
      '<p class="and">And</p>' +

      '<h2>Employee Details</h2>' +
      '<table class="grid"><colgroup><col class="l"><col><col class="l"><col></colgroup>' +
      '<tr><th>Name</th><td>' + val(c.name) + '</td><th>Surname</th><td>' + val(c.surname) + '</td></tr>' +
      '<tr><th>ID</th><td class="mono">' + val(c.id) + '</td><th>Cell</th><td class="mono">' + val(c.cell) + '</td></tr>' +
      '<tr><th>Sex (M/F)</th><td>Male ' + box(male) + ' &nbsp; Female ' + box(female) + '</td>' +
      '<th>Disability</th><td>Yes ' + box(c.disability === 'Yes') + ' &nbsp; No ' + box(c.disability === 'No') + '</td></tr>' +
      '<tr><th>Primary Language</th><td>' + val('') + '</td><th rowspan="2">Physical Address</th><td rowspan="2">' + val(c.address) + '</td></tr>' +
      '<tr><th>Other Languages</th><td>' + val('') + '</td></tr>' +
      '<tr><th>Highest Education Level Achieved</th><td>' + val(c.qualification) + '</td><th>Local Municipality</th><td>' + val(c.local) + '</td></tr>' +
      '<tr><th>Other qualifications</th><td>' + val('') + '</td><th>Ward</th><td>' + val(c.ward) + '</td></tr>' +
      '<tr><th>Grant Received (Y/N)</th><td>Yes ' + box(false) + ' &nbsp; No ' + box(false) + '</td><th>Grant type</th><td>' + val('') + '</td></tr>' +
      '</table>' +

      '<h2>Employment Details</h2>' +
      '<table class="grid emp"><colgroup><col class="w"><col><col class="w2"><col></colgroup>' +
      '<tr><th>Name of project</th><td colspan="3">' + esc(JOB.project) + '</td></tr>' +
      '<tr><th>Place of work</th><td colspan="3">' + val(place) + '</td></tr>' +
      '<tr><th>Job Title</th><td colspan="3">' + esc(JOB.title) + '</td></tr>' +
      '<tr><th>Duties</th><td colspan="3">' + esc(JOB.duties) + '</td></tr>' +
      '<tr><th>Contract Start Date</th><td>' + val('') + '</td><th>Contract Finish Date</th><td>' + val('') + '</td></tr>' +
      '<tr><th>The wage is</th><td colspan="3"><strong>' + esc(JOB.wage) + '</strong></td></tr>' +
      '</table>' +

      '<h2>Special Conditions</h2>' +
      '<table class="grid special"><tr><td>' + esc(SPECIAL.text) + points(SPECIAL.points) + '</td>' +
      '<td><strong>Payment</strong>' + points(PAYMENT) + '</td></tr>' +
      '<tr><td colspan="2"><strong>' + esc(PPE[0]) + '</strong>' + esc(PPE[1]) + '</td></tr></table>' +

      '<h2>Acceptance</h2>' +
      '<table class="grid sign"><tr><th>Employer Name</th><th>Employer Signature</th><th>Employee Name</th><th>Employee Signature</th></tr>' +
      '<tr><td></td><td></td><td class="pre">' + esc(fullName) + '</td><td></td></tr>' +
      '<tr><th>Witness 1 Name</th><th>Witness 1 Signature</th><th>Witness 2 Name</th><th>Witness 2 Signature</th></tr>' +
      '<tr><td></td><td></td><td></td><td></td></tr>' +
      '</table>' +
      '</td></tr></tbody></table></main>' +

      '<main class="page terms"><table class="frame">' + foot + '<tbody><tr><td>' +
      '<h1 class="app">APPENDIX E – Conditions of Service</h1>' +
      '<div class="cols">' + conditionsHtml() + '</div>' +
      '<p class="ack">I, <strong>' + esc(fullName) + '</strong> (ID ' + esc(c.id) + '), confirm that these conditions of service were explained to me ' +
      'in a language I understand and that I received a copy.</p>' +
      '<table class="grid sign"><tr><th>Employee Signature</th><th>Date</th><th>Employer Signature</th><th>Date</th></tr>' +
      '<tr><td></td><td></td><td></td><td></td></tr></table>' +
      '</td></tr></tbody></table></main></body></html>';
  }

  var CSS = [
    '@page { size: A4; margin: 8mm 10mm 7mm; }',
    '* { box-sizing: border-box; }',
    'body { margin: 0; font: 8.8pt/1.25 Arial, Helvetica, sans-serif; color: #111; background: #e9ece9; }',
    '.toolbar { position: sticky; top: 0; z-index: 2; display: flex; gap: 14px; align-items: center; padding: 10px 16px; background: #0a6b3d; color: #fff; font-size: 11pt; }',
    '.toolbar button { font: inherit; font-weight: bold; padding: 8px 16px; border: 0; border-radius: 6px; background: #ffd21f; color: #111; cursor: pointer; }',
    '.page { width: 210mm; margin: 16px auto; padding: 10mm 11mm 8mm; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.15); }',
    'table.frame { width: 100%; border-collapse: collapse; } table.frame > tbody > tr > td, table.frame > tfoot > tr > td { padding: 0; }',
    '.initials { display: flex; gap: 3mm; align-items: flex-end; justify-content: flex-end; padding-top: 2mm; font-size: 6.5pt; }',
    '.initials .who { margin-right: auto; color: #555; }',
    '.initials .ib { width: 15mm; height: 10mm; border: 1px solid #111; padding: 1px 2px; }',
    '.logos { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; }',
    '.logos .ecdoh { height: 14mm; } .logos .epwp { height: 15.5mm; }',
    '.intro { font-style: italic; text-align: center; font-size: 8pt; margin: 1px 0 3px; }',
    'h1 { font-size: 11.5pt; text-align: center; border: 1px solid #111; padding: 3px; margin: 0 0 2px; }',
    'h2 { font-size: 9.5pt; margin: 5px 0 2px; }',
    '.and { text-align: center; font-weight: bold; margin: 1px 0 -2px; }',
    'table.grid { width: calc(100% - 1px); border-collapse: collapse; table-layout: fixed; }',
    '.grid th, .grid td { border: 1px solid #111; padding: 2px 5px; vertical-align: top; text-align: left; }',
    '.grid th { font-weight: normal; background: #f3f5f3; }',
    '.grid col.l { width: 21%; } .grid col.w { width: 24%; } .grid col.w2 { width: 20%; }',
    '.grid td { font-weight: bold; } .grid.special td, .grid.sign td { font-weight: normal; }',
    '.mono { letter-spacing: .04em; }',
    '.cb { display: inline-block; width: 11px; height: 11px; border: 1px solid #111; vertical-align: -2px; text-align: center; line-height: 10px; font-size: 9px; }',
    '.special td { font-size: 7.6pt; line-height: 1.2; width: 50%; } .special ol { margin: 1px 0 0; padding-left: 16px; }',
    '.sign th { font-size: 8pt; padding: 1px 5px; } .sign td { height: 9mm; } .sign td.pre { vertical-align: bottom; font-weight: bold; }',
    '.terms h1.app { border: 0; text-align: left; font-size: 11.5pt; padding: 0; margin-bottom: 2px; }',
    '.cols { column-count: 2; column-gap: 7mm; font-size: 8.2pt; line-height: 1.28; }',
    '.cl h3 { font-size: 8.8pt; margin: 6px 0 2px; break-after: avoid; }',
    '.clause { display: flex; gap: 4px; margin: 0 0 2px; } .clause > .n { flex: 0 0 9mm; }',
    'ol.sub { list-style: none; margin: 1px 0 0; padding: 0; } ol.sub li { display: flex; gap: 4px; } ol.sub .n { flex: 0 0 6mm; }',
    '.ack { margin: 10px 0 5px; font-size: 9pt; break-inside: avoid; }',
    '@media print {',
    '  body { background: #fff; }',
    '  .toolbar { display: none; }',
    '  .page { width: auto; margin: 0; padding: 0; box-shadow: none; }',
    '  .page.terms { break-before: page; }',
    '  .grid th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
    '}'
].join('\n');

  /**
   * The same contract drawn into a PDF, for the bulk download. doc is the PDF
   * writer of the website (index.html); widthOf(text, size, bold) measures text.
   * Pictures: Im1 is the department logo, Im2 the EPWP logo ({ w, h }).
   */
  function draw(doc, widthOf, logos, c, inst) {
    var L = 30, R = doc.width - 28, TOP = 24, FOOT = doc.height - 50, INK = '#111111';   // FOOT: the initials boxes start below it
    var fullName = ((c.name || '') + ' ' + (c.surname || '')).trim();
    var place = inst ? inst.name + (inst.district ? ', ' + inst.district : '') : '';
    var y = TOP;

    function wrap(text, size, bold, max) {
      var lines = [];
      doc.safe(text).split('\n').forEach(function (par) {
        var line = '';
        par.split(' ').forEach(function (w) {
          while (widthOf(w, size, bold) > max) {   // a word longer than the line, such as an address without spaces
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
      });
      return lines;
    }
    function frame(x, top, w, h) {
      [[x, top, w, 0.7], [x, top + h, w + 0.7, 0.7], [x, top, 0.7, h], [x + w, top, 0.7, h]].forEach(function (b) {
        doc.rect(b[0], b[1], b[2], b[3], INK);
      });
    }
    function centre(text, size, bold, at) { doc.text((L + R - widthOf(doc.safe(text), size, bold)) / 2, at, text, size, bold, INK); }
    function tick(x, base, on) {
      frame(x, base - 7.5, 8.5, 8.5);
      if (!on) return;
      var Y = function (v) { return (doc.height - base + v).toFixed(2); };
      doc.ops.push('q 1.3 w 0.067 0.067 0.067 RG ' + (x + 1.8).toFixed(2) + ' ' + Y(3) + ' m ' + (x + 3.8).toFixed(2) + ' ' + Y(0.9) + ' l ' +
        (x + 7.2).toFixed(2) + ' ' + Y(6) + ' l S Q');
    }

    /* A table. cols: widths in percent. rows: lists of cells { t: text, th, b: bold, span, down: rows it covers,
     * ticks: [[label, on]], list: [numbered points under the text] }; opt: { size, min: lowest row height }. */
    function table(cols, rows, opt) {
      var size = (opt && opt.size) || 8.8, lead = size * 1.24, pad = 5, W = R - L;
      var xs = [L];
      cols.forEach(function (p) { xs.push(xs[xs.length - 1] + W * p / 100); });
      var taken = {}, cells = [], heights = rows.map(function () { return (opt && opt.min) || 0; });
      rows.forEach(function (row, ri) {
        var ci = 0;
        row.forEach(function (cell) {
          while (taken[ri + ':' + ci]) ci++;
          var span = cell.span || 1, down = cell.down || 1;
          for (var a = 0; a < down; a++) for (var b = 0; b < span; b++) taken[(ri + a) + ':' + (ci + b)] = 1;
          var w = xs[ci + span] - xs[ci], lines = [];
          if (cell.t) wrap(cell.t, size, !!cell.b, w - pad * 2).forEach(function (t) { lines.push([0, t]); });
          (cell.list || []).forEach(function (t, k) {
            wrap(t, size, false, w - pad * 2 - 13).forEach(function (l, j) { lines.push([13, l, j ? '' : 'abcdef'.charAt(k) + '.']); });
          });
          cells.push({ c: cell, r: ri, down: down, x: xs[ci], w: w, lines: lines, h: Math.max(1, lines.length) * lead + 5 });
          ci += span;
        });
      });
      cells.forEach(function (k) { if (k.down === 1) heights[k.r] = Math.max(heights[k.r], k.h); });
      cells.forEach(function (k) {
        if (k.down === 1) return;
        var have = heights.slice(k.r, k.r + k.down).reduce(function (t, h) { return t + h; }, 0);
        if (k.h > have) heights[k.r + k.down - 1] += k.h - have;
      });
      var tops = [y];
      heights.forEach(function (h) { tops.push(tops[tops.length - 1] + h); });
      cells.forEach(function (k) {
        var top = tops[k.r], h = tops[k.r + k.down] - top, base = top + 2.5 + size * 0.95;
        if (k.c.th) doc.rect(k.x, top, k.w, h, '#f3f5f3');
        frame(k.x, top, k.w, h);
        if (k.c.low) base = top + h - 4 - (k.lines.length - 1) * lead;
        k.lines.forEach(function (l, j) {
          if (l[2]) doc.text(k.x + pad, base + j * lead, l[2], size, false, INK);
          doc.text(k.x + pad + l[0], base + j * lead, l[1], size, !!k.c.b, INK);
        });
        var tx = k.x + pad;
        (k.c.ticks || []).forEach(function (t) {
          doc.text(tx, base, t[0], size, true, INK);
          tx += widthOf(t[0], size, true) + 4;
          tick(tx, base, t[1]);
          tx += 20;
        });
      });
      y = tops[tops.length - 1];
    }
    var th = function (t, more) { return Object.assign({ t: t, th: true }, more); };
    var td = function (t, more) { return Object.assign({ t: t === undefined || t === null ? '' : String(t), b: true }, more); };
    function heading(t) { y += 13; doc.text(L, y, t, 9.5, true, INK); y += 4; }

    // Page 1: the contract itself
    var lh = 39, eh = 43;
    doc.image(L, y, lh * logos.w / logos.h, lh, 'Im1');
    var ew = eh * logos.partner.w / logos.partner.h;
    doc.image(R - ew, y, ew, eh, 'Im2');
    y += eh + 11;
    centre(INTRO, 8, false, y);
    y += 5;
    frame(L, y, R - L, 18);
    centre('EPWP CONTRACT OF EMPLOYMENT between', 11.5, true, y + 13);
    y += 19;
    heading('Employer Details');
    table([21, 29, 21, 29], [
      [th('Name'), td(EMPLOYER.name), th('Address', { down: 4 }), td(EMPLOYER.address.replace(/<br>/g, '\n'), { down: 4 })],
      [th('Telephone'), td(EMPLOYER.telephone)], [th('Email'), td(EMPLOYER.email)], [th('Contact'), td('')]]);
    centre('And', 8.8, true, y + 11);
    y += 4;
    heading('Employee Details');
    table([21, 29, 21, 29], [
      [th('Name'), td(c.name), th('Surname'), td(c.surname)],
      [th('ID'), td(c.id), th('Cell'), td(c.cell)],
      [th('Sex (M/F)'), { ticks: [['Male', c.gender === 'Male'], ['Female', c.gender === 'Female']] },
        th('Disability'), { ticks: [['Yes', c.disability === 'Yes'], ['No', c.disability === 'No']] }],
      [th('Primary Language'), td(''), th('Physical Address', { down: 2 }), td(c.address, { down: 2 })],
      [th('Other Languages'), td('')],
      [th('Highest Education Level Achieved'), td(c.qualification), th('Local Municipality'), td(c.local)],
      [th('Other qualifications'), td(''), th('Ward'), td(c.ward)],
      [th('Grant Received (Y/N)'), { ticks: [['Yes', false], ['No', false]] }, th('Grant type'), td('')]]);
    heading('Employment Details');
    table([24, 26, 20, 30], [
      [th('Name of project'), td(JOB.project, { span: 3 })], [th('Place of work'), td(place, { span: 3 })],
      [th('Job Title'), td(JOB.title, { span: 3 })], [th('Duties'), td(JOB.duties, { span: 3 })],
      [th('Contract Start Date'), td(''), th('Contract Finish Date'), td('')],
      [th('The wage is'), td(JOB.wage, { span: 3 })]]);
    heading('Special Conditions');
    table([50, 50], [[{ t: SPECIAL.text, list: SPECIAL.points }, { t: 'Payment', list: PAYMENT }], [{ t: PPE[0] + PPE[1], span: 2 }]], { size: 7.6 });
    heading('Acceptance');
    var line = function (a, b, d, e, name) {
      table([25, 25, 25, 25], [[th(a), th(b), th(d), th(e)]], { size: 8 });
      table([25, 25, 25, 25], [[{ t: '' }, { t: '' }, { t: name || '', b: true, low: true }, { t: '' }]], { min: 27 });
    };
    line('Employer Name', 'Employer Signature', 'Employee Name', 'Employee Signature', fullName);
    line('Witness 1 Name', 'Witness 1 Signature', 'Witness 2 Name', 'Witness 2 Signature');

    // Appendix E: two columns, as many pages as it needs
    var gap = 20, cw = (R - L - gap) / 2, size = 8.2, lead = 10.4, items = [];
    CONDITIONS.forEach(function (sec) {
      items.push({ h: 5, gap: true });
      wrap(sec[0], 8.8, true, cw).forEach(function (t) { items.push({ h: 12, keep: true, parts: [[0, t, 8.8, true]] }); });
      sec[1].forEach(function (cl) {
        var ind = cl[0] ? 27 : 0;
        wrap(cl[1], size, false, cw - ind).forEach(function (t, k) {
          items.push({ h: lead, parts: (k || !cl[0] ? [] : [[0, cl[0], size]]).concat([[ind, t, size]]) });
        });
        (cl[2] || []).forEach(function (sub) {
          wrap(sub[1], size, false, cw - ind - 17).forEach(function (t, k) {
            items.push({ h: lead, parts: (k ? [] : [[ind, sub[0], size]]).concat([[ind + 17, t, size]]) });
          });
        });
        items.push({ h: 2, gap: true });
      });
    });
    /** Lays items out in one column from index i; returns where the next column starts. */
    function column(i, height, x, top, show) {
      var used = 0;
      while (i < items.length && items[i].gap) i++;   // no white space at the top of a column
      for (; i < items.length; i++) {
        var it = items[i];
        if (used + it.h > height) break;
        // A heading moves to the next column with its first two lines.
        if (it.keep && used + it.h + lead * 2 > height) break;
        used += it.h;
        if (show && it.parts) it.parts.forEach(function (p) { doc.text(x + p[0], top + used - 2.5, p[1], p[2], !!p[3], INK); });
      }
      return i;
    }
    var ack = wrap('I, ' + fullName + ' (ID ' + c.id + '), confirm that these conditions of service were explained to me in a language ' +
      'I understand and that I received a copy.', 9, false, R - L);
    var ackH = 14 + ack.length * 11.5 + 14 + 28;
    var at = 0, first = true;
    while (at < items.length) {
      doc.newPage();
      y = TOP;
      if (first) { y += 10; doc.text(L, y, 'APPENDIX E - Conditions of Service', 11.5, true, INK); y += 6; first = false; }
      var room = FOOT - y, height = room;
      // The last page: both columns equally long, with the acknowledgement under them.
      if (column(column(at, room - ackH), room - ackH) >= items.length) {
        height = 20;
        while (column(column(at, height), height) < items.length) height += 4;
      }
      var mid = column(at, height, L, y, true);
      at = column(mid, height, L + cw + gap, y, true);
      y += height;
    }
    if (y + ackH > FOOT) { doc.newPage(); y = TOP; }
    y += 14;
    ack.forEach(function (t) { doc.text(L, y, t, 9, false, INK); y += 11.5; });
    table([25, 25, 25, 25], [[th('Employee Signature'), th('Date'), th('Employer Signature'), th('Date')]], { size: 8 });
    table([25, 25, 25, 25], [[{ t: '' }, { t: '' }, { t: '' }, { t: '' }]], { min: 27 });

    // Every page: whose contract, the page number, and boxes for both parties' initials
    doc.pages.forEach(function (ops, i) {
      doc.ops = ops;
      var top = doc.height - 46;
      doc.text(L, top + 26, fullName + ' - ' + c.ref + ' - page ' + (i + 1) + ' of ' + doc.pages.length, 6.5, false, '#555555');
      ['Employer', 'Employee'].forEach(function (t, k) {
        var x = R - 93 + k * 50;
        frame(x, top, 43, 28);
        doc.text(x + 3, top + 7.5, t, 6.5, false, INK);
      });
    });
  }

  /** Opens the contract of one selected candidate in a new tab. Returns false if the browser blocked it. */
  function open(candidate, institution) {
    var html = build(candidate, institution, location.href);
    var url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    var win = window.open(url, '_blank');
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    return !!win;
  }

  window.EPWPContract = { open: open, build: build, draw: draw };
})();
