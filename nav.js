// ============================================================
// RelayFleet — one navigation, nine destinations.
// The brief asks for nine places instead of sixteen. Rather than rebuild every panel,
// the existing destinations are GROUPED: the sidebar shows nine, and opening one reveals
// its related screens as sub-tabs across the top of the page. Every panel, every
// data-target and every piece of wiring is untouched — only the way in changes.
// ============================================================
// The version shown at the bottom of the left sidebar. BUMP IT every time the app changes (2.1 -> 2.2 -> 2.3 ...), and add a line to
// docs/VERSIONS.md saying what changed. A new big release goes to 3.0.
const RELAY_VERSION = { n: '2.80', date: '2026-12-29', note: 'Blur behind every form' };
// v2.10: "What's new": click "Relay vX.Y" at the bottom of the menu. Plain words for the shop; the full list is docs/VERSIONS.md.
const RELAY_NEWS = [
  ['2.80', '29 Dec 2026', ['Every form (new work order, estimate or invoice, customer, part, payment) opens in a window with the page blurred behind it. A click beside it never loses what you typed.']],
  ['2.79', '29 Dec 2026', ['Help and quick actions (a question, a new name, a password, a reply) open in a small window with the page blurred behind it. Pages stay pages.', 'Settings: each card says what is set, off or missing. Company shows your logo big, and how your name and address look on an invoice while you type.']],
  ['2.78', '28 Dec 2026', ['Settings has a home page: every page is a card that says what is set and what is missing. Or type a word, such as tax or logo, and Relay takes you there.', 'Each Settings page has its own Save, and it changes only that page. Email, rates, sign-in safety and your QR code have pages of their own.']],
  ['2.77', '28 Dec 2026', ['One New button at the top starts everything: work order, estimate or invoice, counter sale, appointment, customer, unit, part. What you opened last is now in the search box.', 'Share, at the top: your request page as a QR code. Send it to a customer, or print a poster, truck stickers and business cards.', 'Parts & inventory is calmer: one line of totals, what needs you, and the rest behind Filter and the ⋯ menu.']],
  ['2.76', '28 Dec 2026', ['Our Privacy Policy is rewritten in plain words: what Relay keeps, who helps us run it, and how long. The link is on the sign-in page.']],
  ['2.75', '28 Dec 2026', ['Connect your Gmail or Outlook with one button: Sign in with Google or Microsoft (Settings, Company).']],
  ['2.74', '28 Dec 2026', ['Connecting your own email is simple now: type your address and Relay finds the rest (Settings, Company).']],
  ['2.73', '28 Dec 2026', ['Changes behind the scenes. Nothing moves or looks different.']],
  ['2.72', '28 Dec 2026', ['relayfleet.us has a new front page. Nothing changed inside your shop.']],
  ['2.71', '27 Dec 2026', ['Record payment is now also beside a draft invoice, under Send: on Estimates & invoices and on the work order. Relay finalizes the invoice first; nothing is emailed.', 'Estimates and invoices open faster.']],
  ['2.70', '26 Dec 2026', ['Record payment and Mark paid work at once on a draft invoice: Relay no longer asks first which mechanic did the work. If something is missing, the page moves to it.', 'When a work order already has an estimate or an invoice, Relay says so and gives its number.']],
  ['2.69', '23 Dec 2026', ['Changes behind the scenes. Nothing moves or looks different.']],
  ['2.68', '23 Dec 2026', ['Prices for one customer: on the customer’s form, set an own labor rate and a discount in percent. Every new estimate and invoice uses them by itself, and one click goes back to shop prices.', 'Team & time: time cards by week, one line per technician. Click a technician for the time card of the week, and print it.', 'Finance opens faster, with clearer numbers and a cleaner chart.']],
  ['2.67', '22 Dec 2026', ['Made for phones: the Send page shows the email and text first, the preview under it, and Send always at the bottom. On a work order the menu stays on the screen, all steps and tabs are visible, and every labor and part line is a small card with nothing cut off.']],
  ['2.66', '22 Dec 2026', ['Estimates and invoices are big and easy to read. On a work order the paper has its buttons beside it. On Estimates & invoices, click a row and the paper opens over the whole page, with Whole page and next / previous. A new estimate or invoice opens the work order itself, ready for the work. A payment shows in the list right away. The top of a work order no longer lets the page show through.']],
  ['2.65', '22 Dec 2026', ['One work order has one estimate and one invoice. See both on the new Estimate & invoice tab, exactly as the customer sees them, and change, print or send them there. The Estimates & invoices page shows one row per work order with the paper next to it. Send opens at once. The board shows the hours worked on each job. The status moves by itself, with Undo, and you choose the rules in Settings → Work order status.']],
  ['2.64', '22 Dec 2026', ['The work order is a simple page now, not a pop-up: one status line, tabs (Work, Inspection, Photos & files, Messages, History), one money card and one details card where you change the technician, priority and due date. Send, Print, Record payment, the receipt and edit forms open as pages with a back arrow; questions show next to the button you pressed. Nothing was removed: the rest is under More details, + More and the More menu.']],
  ['2.63', '22 Dec 2026', ['Customers, units, purchase orders and vendors like BigShop: clean tables with quick views (Owes money, Due for service, Late); a customer or a unit opens as a page with everything in tabs; Take payment, Statement and Merge on the customer page; Export the customer list; receive a whole purchase order at once or email it to the vendor; a page per vendor with paid and unpaid bills; quick filters above the parts catalog. Also fixed: a customer opened from a work order no longer hides behind it, and Invoice + Pay can no longer be pressed twice (one question instead of two).']],
  ['2.62', '21 Dec 2026', ['Work order like BigShop, part 3: a timer on each labor (Pause asks why), ✦ AI hours and your rate list on labor lines; the Balance due card with Shop supplies, EPA, Discount and Tax on/off you can change; editable dates; labor times in the Timeline; the QuickBooks box and tiles (Edit, POs, Inv, Profit, Audit); Record Payment with Full Balance and payment cards, then the receipt to print, email or text; the inspection on the whole screen (+ Add Custom Item, AI Rewrite, microphone) and Send Inspection to Customer; service notes marked On invoice print on the PDF.']],
  ['2.61', '21 Dec 2026', ['Work order like BigShop: the customer, unit and VIN under the number; ✦ Suggest title and labels; change the customer or vehicle from their box and edit them in place (VIN lookup and Scan); the description with Undo, Add Notes to Invoice, AI Rewrite, AI Create Services and Save; Assign an inspection; failed inspection items become services; No Duplicates, a note per service, Shop supplies %, drag lines between services; Service writer, Due date, Convert from Invoice; Print with a Task Sheet; Send shows the customer preview and can go to several emails. No more blank pages or pop-ups; the board cards look like Shopmonkey and Fullbay again.']],
  ['2.60', '21 Dec 2026', ['Work order: Send shows the real estimate or invoice on the left, as the customer gets it, with Print and Download (also from the estimate and invoice editor). Change the customer and the vehicle on the work order: pick one, or add one with the VIN (Relay fills year, make, model and engine) or Scan it. ✦ Rewrite next to the complaint, findings, cause, correction and service names. ✦ Draft with Natasha adds her suggested work as a new service. No more jumping after Convert or a payment.']],
  ['2.59', '21 Dec 2026', ['Work order: after Convert or a payment it refreshes in place and stays where you were (no Loading, no jump). Escape in the payments window closes only that window. The payment form opens ready to fill in. The part list stays right under its box.']],
  ['2.58', '21 Dec 2026', ['Work order: Convert to invoice and Invoice + Pay stay on the work order (no jumping to the old page). The estimate’s services and parts become the invoice. Payments open in a window on top of the work order. Other estimates and invoices of the work order are listed under Order status and open as a PDF.']],
  ['2.57', '20 Dec 2026', ['Work order: parts are added in one place, the Services card, and count in the estimate and invoice. Clicking a part line lists your parts (it also works in Safari). Parts taken from stock the old way show in a box with Add to the estimate. A work order with an old empty estimate shows its newest estimate or invoice.']],
  ['2.56', '19 Dec 2026', ['Sidebar and Work orders board cards back as they were; the unit strip on a work order no longer covers the page when you scroll.']],
  ['2.55', '19 Dec 2026', ['New Overview: the shop board moved off this page (it is on Work orders). On top, How the shop is doing: sales, gross profit, average invoice, hours billed, estimates approved and unpaid, each against the period before. Below, Before you start today: who is clocked in and how booked each technician is, today’s appointments and roadside calls, the shop floor and bays, what is waiting on someone, low parts and late orders, and money.']],
  ['2.53', '19 Dec 2026', ['Work orders page like BigShop: Board, Grouped or List. The board has a column for each stage (Service requests, Estimate, Approved, In progress, Work completed, Invoiced) with the count, hours and money; each card shows No auth or Stale, the unit, the work, the customer, progress and what is due. The chips on top (waiting for approval, waiting for parts, stale 5+ days) filter it.']],
  ['2.52', '19 Dec 2026', ['Work order, the rest like BigShop: type the work order name; labor lines have a status (Pending, In progress, Paused, Complete), a technician and expected hours; + Tire (with the waste tire fee), + Material, + Sub and + EPA; reserve parts for the job (approved parts are reserved by themselves); authorize, decline or set pending each service, or Authorize all; save a service as a template; Send opens a window with what the customer sees, email or text and Copy link; the payments show in Balance due with a printable receipt. Settings → Rates & fees: EPA fee and waste tire fee. The customer approves each service.']],
  ['2.51', '19 Dec 2026', ['Work order like BigShop, in Relay colors: the arrow status bar (Estimate › Approved › In progress › Work completed › Invoiced) with Send and Print stays on top; the job card has the customer and the vehicle side by side; inspections; each service is a card with its own small tables for labor, parts (part #, cost, price) and fees, + chips and a tax and total line; search or pick a template to add a service. On the right, always in view: Balance due with Invoice + Pay, Assignment, Timeline, Financials, Workflow status and Order status.']],
  ['2.50', '19 Dec 2026', ['Work order, easier: Send (estimate or invoice), Print and More on top; the customer and the vehicle side by side; the work grouped by service — each repair (for example "Brake job, rear axle") is one card with its labor, parts and fees and its own total; type the lines right in it, + Add service for the next repair. It saves as you go. Take payment is on the right with the money. Labor time, parts used, inspection, photos, messages and history fold open on the same page.']],
  ['2.49', '18 Dec 2026', ['Work order, new look: the status bar runs along the top (click New, In progress, Waiting or Done; Invoiced and Paid follow the invoice). Left: the job, the inspection and The work — labor, parts and fees in one card with + Labor, + Part, + Fee. Right: Balance due with one main button, then assignment and the timeline. Cancel is under More.']],
  ['2.48', '18 Dec 2026', ['New look, step 1: the sidebar is a little smaller and roomier (smaller icons and text, nothing crowded), every button and field in page headers and toolbars is the same height, table headings look the same everywhere, and work-order numbers are readable in dark mode.']],
  ['2.47', '18 Dec 2026', ['QuickBooks (test shops): payments now go both ways. A payment recorded in Relay goes to QuickBooks; a payment made in QuickBooks comes into Relay (checked every 15 minutes). Nothing is ever paid twice.']],
  ['2.46', '18 Dec 2026', ['QuickBooks (test shops): Stop sending now also stops what is waiting; Retry all; sales tax can go as its own line so QuickBooks shows exactly Relay\'s total.']],
  ['2.45', '18 Dec 2026', ['QuickBooks (test shops): invoices and estimates can now go to your QuickBooks by themselves. Never over one that is paid, voided or changed there.']],
  ['2.44', '18 Dec 2026', ['QuickBooks (test shops): match your accounts and customers to your own QuickBooks. Nothing is linked, imported or added until you tick it.']],
  ['2.43', '18 Dec 2026', ['Settings → Integrations: the QuickBooks download files now have their own heading, under the place where a live QuickBooks connection is being tested.']],
  ['2.42', '17 Dec 2026', ['Parts & prices: the list view is gone and everything it had is in the catalog: vendor and category filters, Low stock / Below zero / None on hand, Services, and in each part\'s window Edit, Count, Move, History, Usage and Remove. Fixed: Count and History did nothing from the catalog.']],
  ['2.41', '17 Dec 2026', ['Parts & prices opens as a catalog: Brakes, Suspension, Tires & wheels, Engine and Body, each part with a photo. Tap a part for its details or Add to estimate. List view still shows the old rows.']],
  ['2.40', '14 Dec 2026', ['Record payment now opens the Payments section and puts the cursor in the amount (it did nothing when the section was folded).']],
  ['2.39', '13 Dec 2026', ['A customer paying at the counter: open the draft invoice and press Record payment (or Mark paid in full). No need to email it first.']],
  ['2.38', '13 Dec 2026', ['Your shop\'s Relay email address is now yourname@mail.relayfleet.us (see Settings → Company). New invoices and answers go out from it.', 'Customers answering an older email at your old @relayfleet.us address still reach you in Email: nothing is lost.']],
  ['2.37', '12 Dec 2026', ['Email: send one email to several people (To and Cc). Start typing a name or email and pick from your customers and past emails.', 'More room to read: the email and your answer scroll together, and \"Wider\" gives the email the whole box.']],
  ['2.36', '12 Dec 2026', ['Email: a new email has a subject, and you can attach photos and files (from your phone or computer, or an invoice, estimate or work order photos from Relay).', 'Pictures show right inside the email; tap one to see it big. On a phone the open email fills the screen.']],
  ['2.35', '11 Dec 2026', ['Connect your own email (Gmail, Yahoo, iCloud and others) in Settings → Company: its Inbox comes into Email, never spam.', 'Once connected, invoices, estimates and answers go out from your own address. Your Relay address stays as the backup.']],
  ['2.34', '11 Dec 2026', ['Messages is now called Email, and it works like Outlook: folders, your list and the email side by side on a computer.', 'On a phone: tap an email to read it full screen, swipe it left to archive, and "New email" is at the top.']],
  ['2.33', '11 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.32', '11 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.31', '11 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.30', '11 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.29', '10 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.28', '10 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.27', '10 Dec 2026', ['Many-trailer invoices are now a simple list: one row per trailer with its unit, spot, work and amount. Tap "+ Add trailer", type the unit (or scan the VIN), the spot, pick the work, and press Add. Tap a trailer to change it.']],
  ['2.26', '9 Dec 2026', ['One invoice for many trailers: in an invoice, press "Many trailers". Each trailer has its own section with unit, VIN, year/make/model, spot, date and its own lines and total.',
    'Add trailers by typing the unit number or VIN, scanning the VIN, or pasting a list from a spreadsheet. "Add a line to many trailers" puts the same job on all of them at once.',
    'The PDF lists every trailer on page 1, then each trailer\'s work. Choose "Summary only" for the list alone, and tick "Email a spreadsheet" to send every line as a spreadsheet too.']],
  ['2.25', '9 Dec 2026', ['If a computer\'s browser is too old for Relay (for example Safari on an older Mac), the sign-in page now says so and how to fix it: update Safari or use Google Chrome.']],
  ['2.24', '9 Dec 2026', ['Behind the scenes for the Relay team only. Nothing changes on your screens.']],
  ['2.23', '8 Dec 2026', ['On phones: the invoice window has one slim bar at the bottom (total, the main buttons, ⋯), and nothing hides behind it.',
    'On phones, lists are compact cards: invoices (number, customer, date, amount), completed work orders and parts (name, stock, price). Other lists name each line, for example "AI line: Off".',
    'On phones the chat button is smaller and steps aside when a menu is open, the side menu scrolls all the way down, and the Parts ⋯ menu has Scan many and Labels.']],
  ['2.22', '8 Dec 2026', ['New "Scan" button in the top bar (and "Scan a part" in the + menu): scan a part and its card opens, with stock in each place. From there: Receive, Use on a work order, Move, Count, Print label.',
    'Parts & inventory: "Scan many" receives a delivery or counts a shelf by scanning (each scan adds 1), and "Labels" prints barcode labels: 30 per sheet or one at a time on a label printer.',
    'Parts with no barcode can get a Relay code (RF00001, RF00002, ...) in one click. A barcode now belongs to one part only.',
    'Mechanics have "Scan a part" on their screen: they see the stock and add the part to their own work order.']],
  ['2.21', '7 Dec 2026', ['Relay now notes when each person last used it (at most every 5 minutes, only while they are using it). Only the Relay admin sees it.']],
  ['2.20', '7 Dec 2026', ['Reports count every sent or paid invoice once. Sales are shown before tax, and tax is shown on its own.',
    'Gross margin only counts invoices where the parts cost is known, and says on how many. Nothing is guessed.',
    'New on Reports: sales from invoices month by month, top services and parts, and the fees charged. Click any month, service, part, mechanic, customer or unit to see the invoices behind it, and download them as a spreadsheet file.']],
  ['2.19', '6 Dec 2026', ['Your own percent fees: Settings, Billing, "Your fees". Add a card fee, an EFS fee or any other fee in percent, and choose the way of paying that offers it.',
    'On an invoice, "+ Add fee" puts any of them on. Each is its own line the customer sees, worked out from the work. There is never a fee on a fee.',
    'Recording a payment or a counter sale offers the fees tied to the way they pay (for example Money code offers the EFS fee).']],
  ['2.18', '6 Dec 2026', ['The invoice and estimate window is sorted into clear sections: 1 Customer & details, 2 Work & parts, 3 Totals & notes. Nothing was removed and the lines work as before.',
    'Customer & details folds to one line once it is filled in. Click it to change anything.',
    'Below a line, "Office only": Payments, Who did the work · Pay and Credit notes, each folded to one line with a summary. The customer never sees these. They open by themselves when they need you (an overdue payment, a mechanic to choose).',
    'The total is always next to the buttons at the bottom.',
    'Contact address everywhere is now douglas@relayfleet.us (it said support@ in some places).']],
  ['2.17', '6 Dec 2026', ['Parts & inventory: "Add part or service" first asks what you are adding. A Part has a part number, stock and core charge; a Service (an inspection, a diagnostic, labor) only needs a name and a price.',
    'Each item is marked Part or Service, with Parts and Services filters. A part you do not count no longer shows as a service.',
    'On invoices and estimates the list says "Part or service", parts first. A service goes on as a Labor line and never counts as a part or touches stock.']],
  ['2.16', '6 Dec 2026', ['Invoices and estimates: adding a part, labor or any line no longer makes the window blink and jump to the top. The new line lights up once so you see where it went.',
    'Typing a quantity or price updates the amount and the totals straight away, and the cursor stays where you are.']],
  ['2.15', '6 Dec 2026', ['Parts on an invoice now come out of stock, even when no work order was made: 10 brake chambers, 2 on an invoice, 8 left. A draft counts too.',
    'It follows changes: more on the invoice takes more out; less, a removed line, a voided or deleted invoice puts them back. Estimates never touch stock.',
    'Parts a mechanic already recorded on the work order are never taken twice.']],
  ['2.14', '6 Dec 2026', ['"Email invoice" no longer fails with an error when the invoice window was redrawn while it was getting ready to send.']],
  ['2.13', '5 Dec 2026', ['On the Integrations page, the Settings list on the left works again: each item opens Settings at that section (they did nothing).']],
  ['2.12', '5 Dec 2026', ['Counter sale: "+ Sale" sells parts over the counter without a repair. Pick the parts, take the payment (or bill later): Relay makes the invoice and takes the parts out of stock.',
    'The narrow icon-only menu (the ☰ button on a computer) shows each name when you point at it, and the sub-pages of Work orders, Parts and the others, ready to click.',
    'Parts & inventory has one "Add part or service" button again (v2.11 showed two).',
    'Type ANY customer: New estimate or invoice, Counter sale and the Unit form suggest your customers as you type, and a new name is added as a customer when you save.']],
  ['2.11', '5 Dec 2026', ['"+ Work order" and "+ Estimate" are always in the top bar (on a computer).',
    'Each page has its title and main button on one row, and a small "?" with the page\'s tip instead of a tip box.',
    'Settings has its own list on the left, in groups (Your shop, Customers & documents, Team & money, Connections), and the company form uses the full width.',
    'Work orders: the amount of each one (its invoice or estimate), a progress line, counts in the Show filter, and what the list adds up to.',
    '"Get your shop ready" is one slim line with the next step (it could show twice before).']],
  ['2.10', '2 Dec 2026', ['Dashboard: "How it\'s going" shows Today, This week or This month, each number compared with the period before.',
    'Dashboard: "Needs attention" lists what is stuck: work orders with no activity for 7+ days, finished work not invoiced, drafts not sent, overdue invoices, estimates waiting, parts running low. Click one to open the list.',
    'Work orders: a "No activity 9d" tag on work orders nobody has touched for a week, and two new filters.',
    'Natasha suggests questions that fit the page you are on, and offers next questions after each answer.',
    'This "What\'s new" window.']],
  ['2.9', '2 Dec 2026', ['The menu: nothing shows under your account card any more, and sub-pages (like Settings) are plain menu lines.']],
  ['2.8', '2 Dec 2026', ['Card fee: set your percent in Settings, add it to an invoice in one click, or when a customer pays by card. The customer sees it as its own line.',
    '"+ New estimate or invoice" asks which one first.', 'Work orders are a plain list again.',
    'New work order: Road service and In-shop service are clearly marked.', 'Relay admin: Messages for douglas@relayfleet.us, every shop\'s Relay email, and a working menu on phones.']]
];
function relayWhatsNew(){
  const T = s => (typeof relayFmt === 'function' ? relayFmt(s) : s);
  const box = document.createElement('div'); box.className = 'relay-news';
  box.innerHTML = RELAY_NEWS.map(([v, d, items], i) => `<section class="relay-news-v"><h4>Relay v${esc(v)} <span class="meta">${esc(d)}</span>${i === 0 ? ` <span class="relay-news-tag">${esc(T('Latest'))}</span>` : ''}</h4>`
    + `<ul>${items.map(x => `<li>${esc(T(x))}</li>`).join('')}</ul></section>`).join('');
  if(typeof openFormSheet === 'function') openFormSheet(T("What's new in Relay"), [box]);
  else if(typeof relayNotice === 'function') relayNotice(RELAY_NEWS[0][2].join('\n'), { kind: 'info', title: "What's new" });
}
const relayNewsFor = () => typeof session !== 'undefined' && session && ['shop', 'admin'].includes(session.role);   // the notes are about shop screens
document.addEventListener('click', e => { if(e.target.closest && e.target.closest('.nav-version') && relayNewsFor()) relayWhatsNew(); });
document.addEventListener('keydown', e => { if((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('nav-version') && relayNewsFor()){ e.preventDefault(); relayWhatsNew(); } });
const NAV_GROUPS = [
  { id: 'overview',  label: 'Overview',            tabs: ['shop-overview'] },
  { id: 'work',      label: 'Work orders',         tabs: ['shop-jobs', 'shop-requests', 'shop-floor', 'shop-inspections', 'shop-history', 'shop-pastdue'] },
  { id: 'schedule',  label: 'Schedule',            tabs: ['shop-schedule'] },
  { id: 'dispatch',  label: 'Dispatch',            tabs: ['shop-dispatch'] },
  { id: 'customers', label: 'Customers & units',   tabs: ['shop-customers', 'shop-units'] },
  // shops asked for this: decode any VIN, see if it is already a unit, check recalls
  { id: 'vin',       label: 'VIN lookup',          tabs: ['shop-vin'] },
  { id: 'parts',     label: 'Parts & inventory',   tabs: ['shop-inventory'] },
  { id: 'money',     label: 'Estimates & invoices',tabs: ['shop-invoices'] },
  { id: 'messages',  label: 'Email',               tabs: ['shop-messages'] },   // v2 feature 11: customers' replies, and work order messages
  { id: 'team',      label: 'Team & time',         tabs: ['shop-team', 'shop-time'] },
  { id: 'reports',   label: 'Reports',             tabs: ['shop-analytics'] },
  { id: 'finance',   label: 'Finance',             tabs: ['shop-finance'] },   // v2 feature 10: the owner only
  { id: 'settings',  label: 'Settings',            tabs: ['shop-billing', 'shop-integrations'] },
  { id: 'trash',     label: 'Trash',               tabs: ['shop-trash'] }   // v2: recover what was deleted (migration 0082), at the bottom like on a Mac
];
// what each sub-tab is called once it is inside a group (shorter, since the group gives the context)
const NAV_SUB_LABELS = {
  'shop-schedule': 'Schedule', 'shop-jobs': 'All work orders', 'shop-requests': 'Requests', 'shop-floor': 'Board',
  'shop-inspections': 'Inspections', 'shop-history': 'Completed', 'shop-customers': 'Customers',
  'shop-units': 'Units', 'shop-pastdue': 'Past due', 'shop-team': 'Technicians', 'shop-time': 'Time', 'shop-billing': 'Settings',
  'shop-integrations': 'Integrations', 'shop-invoices': 'Estimates & invoices'
};
let navBuilt = false;

function navGroupFor(target){ return NAV_GROUPS.find(g => g.tabs.includes(target)); }
function navTabButton(target){ return document.querySelector(`.dash-tab[data-target="${target}"]`); }
function navVisibleTabs(group){ return group.tabs.filter(t => { const b = navTabButton(t); return b && !b.classList.contains('hidden'); }); }

// Opens a destination. Sub-tabs simply click the original tab button, so every
// existing behaviour — loading, titles, badges — happens exactly as before.
function navOpen(groupId, target){
  const group = NAV_GROUPS.find(g => g.id === groupId); if(!group) return;
  const tabs = navVisibleTabs(group); if(!tabs.length) return;
  const want = target && tabs.includes(target) ? target : tabs[0];
  const btn = navTabButton(want); if(!btn) return;
  btn.click();
  if(want === 'shop-vin' && typeof vinMount === 'function') vinMount(document.getElementById('shop-vin'));
  try { localStorage.setItem('relay.nav.' + groupId, want); } catch(_){}
  navPaint(groupId, want);
}
// Phase 4: no duplicate controls. A toolbar button that just opens a screen now reachable
// as a sub-tab is removed, so there is one way in, not two.
const NAV_DUPLICATES = [['shop-jobs', '#woRequestsBtn'], ['shop-jobs', '[data-target="shop-requests"].ghost-btn']];
function navHideDuplicates(){
  NAV_DUPLICATES.forEach(([panel, sel]) => {
    const p = document.getElementById(panel); if(!p) return;
    p.querySelectorAll(sel).forEach(b => b.classList.add('hidden'));
  });
  // any toolbar button whose only job is to open a sibling sub-tab
  document.querySelectorAll('#shopView .dash-panel .rec-toolbar button, #shopView .dash-panel .wo-toolbar button').forEach(b => {
    const label = (b.textContent || '').trim();
    const sub = [...document.querySelectorAll('#navSubTabs .nav-sub')].find(s => s.textContent.trim() === label);
    if(sub && !b.id.includes('New')) b.classList.add('hidden');
  });
}
function navPaint(groupId, target){
  document.querySelectorAll('[data-navgroup]').forEach(b => {
    const on = b.dataset.navgroup === groupId;
    const g = NAV_GROUPS.find(x => x.id === b.dataset.navgroup);
    b.classList.toggle('hidden', !!g && !navVisibleTabs(g).length);   // a place with nothing this person may open is not shown (Finance: owner only)
    b.classList.toggle('active', on);
    if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const group = NAV_GROUPS.find(g => g.id === groupId);
  const bar = document.getElementById('navSubTabs'); if(!bar || !group) return;
  const tabs = navVisibleTabs(group);
  if(tabs.length < 2){ bar.classList.add('hidden'); bar.innerHTML = ''; return; }   // one screen needs no sub-tabs
  bar.classList.remove('hidden');
  bar.innerHTML = tabs.map(t => {
    const src = navTabButton(t), badge = src && src.querySelector('.nav-badge:not(.hidden)');
    const label = NAV_SUB_LABELS[t] || (src ? src.title : t);
    return `<button type="button" class="nav-sub${t === target ? ' active' : ''}" data-subtab="${t}" data-group="${group.id}" aria-current="${t === target ? 'page' : 'false'}">${esc(label)}${badge ? ` <span class="nav-sub-badge">${esc(badge.textContent.trim())}</span>` : ''}</button>`;
  }).join('');
  navHideDuplicates();
  if(typeof renderNavSubs === 'function') renderNavSubs();   // the sidebar follows the screen
}
// The new design groups the sidebar under four small headings, with Trash last. Only reorders and adds headings:
// every button keeps its id, wiring and badge. (Old design: not called, the list is exactly as before.)
const NAV_DESIGN2 = [['Work', ['overview', 'work', 'schedule', 'dispatch']], ['Customers', ['customers', 'messages', 'vin']],
  ['Money', ['money', 'finance', 'reports']], ['Shop', ['parts', 'team', 'settings']], ['', ['trash']]];
function navRegroup(list){
  const btn = id => list.querySelector(`[data-navgroup="${id}"]`);
  NAV_DESIGN2.forEach(([title, ids]) => {
    if(title){ const h = document.createElement('div'); h.className = 'nav-heading'; h.textContent = title; h.setAttribute('data-group-title', title); list.appendChild(h); }
    else { const sp = document.createElement('div'); sp.className = 'nav-heading nav-heading-gap'; sp.setAttribute('aria-hidden', 'true'); list.appendChild(sp); }
    ids.forEach(id => { const b = btn(id); if(b) list.appendChild(b); });
  });
}
function buildNav(){
  const host = document.querySelector('#shopView .dash-tabs'); if(!host || navBuilt) return;
  if(!document.querySelector('#shopView .dash-tab')) return;
  navBuilt = true;
  // the original tab buttons stay in the page (everything still clicks them) but are hidden
  host.classList.add('nav-grouped');
  const list = document.createElement('div');
  list.className = 'nav-groups';
  list.innerHTML = NAV_GROUPS.map(g => {
    const first = navTabButton(g.tabs[0]);
    const ico = first ? (first.querySelector('.nav-ico') || {}).outerHTML || '' : '';
    return `<button type="button" class="dash-tab nav-group-btn" data-navgroup="${g.id}" title="${esc(g.label)}">${ico}<span class="nav-label">${esc(g.label)}</span><span class="nav-badge hidden" data-gbadge="${g.id}"></span></button>`;
  }).join('');
  host.insertBefore(list, host.firstChild);
  if(window.relayDesign && window.relayDesign.on) navRegroup(list);
  const ver = document.createElement('div'); ver.className = 'nav-version'; ver.id = 'navVersion';
  ver.textContent = 'Relay v' + RELAY_VERSION.n; ver.title = 'v' + RELAY_VERSION.n + ' \u00b7 ' + RELAY_VERSION.date; ver.setAttribute('role', 'button'); ver.tabIndex = 0; ver.setAttribute('data-no-i18n', '');   // a name and a number: the same in every language
  list.appendChild(ver);   // the new design: Work / Customers / Money / Shop
  list.addEventListener('click', e => { const b = e.target.closest('[data-navgroup]'); if(b) navOpen(b.dataset.navgroup, (() => { try { return localStorage.getItem('relay.nav.' + b.dataset.navgroup); } catch(_){ return null; } })()); });
  // the sub-tab bar sits at the top of the page content
  const view = document.getElementById('shopView');
  if(!document.getElementById('navSubTabs')){
    const bar = document.createElement('nav');
    bar.id = 'navSubTabs'; bar.className = 'nav-subtabs hidden'; bar.setAttribute('aria-label', 'Sections');
    const header = view.querySelector('.page-header') || view.querySelector('.dash-panel');
    view.insertBefore(bar, header && header.parentElement === view ? header.nextSibling : view.firstChild);
    bar.addEventListener('click', e => { const b = e.target.closest('[data-subtab]'); if(b) navOpen(b.dataset.group, b.dataset.subtab); });
  }
  navRollUpBadges();
  const open = document.querySelector('#shopView .dash-tab.active:not(.nav-group-btn)');
  const g = open ? navGroupFor(open.dataset.target) : NAV_GROUPS[0];
  navPaint(g ? g.id : 'overview', open ? open.dataset.target : 'shop-overview');
  if(typeof renderNavSubs === 'function') setTimeout(renderNavSubs, 0);
}
// a count on a hidden sub-tab still needs to be seen on its group
function navRollUpBadges(){
  NAV_GROUPS.forEach(g => {
    let total = 0;
    g.tabs.forEach(t => { const b = navTabButton(t); const badge = b && b.querySelector('.nav-badge'); if(badge && !badge.classList.contains('hidden')) total += Number((badge.textContent || '').replace(/\D/g, '')) || 0; });
    const gb = document.querySelector(`[data-gbadge="${g.id}"]`);
    // Only touch the page when the number really changed: writing the same text again is itself
    // a change, which this file is watching for — that would loop forever and freeze the screen.
    const want = total ? String(total) : '';
    if(gb && gb.textContent !== want) gb.textContent = want;
    if(gb && gb.classList.contains('hidden') !== !total) gb.classList.toggle('hidden', !total);
  });
}
if(typeof window !== 'undefined'){
  document.addEventListener('DOMContentLoaded', buildNav);
  let navQueued = false;
  new MutationObserver((records) => {
    // ignore changes the navigation made to its own group badges
    if(records.every(r => { const el = r.target.nodeType === 3 ? r.target.parentElement : r.target; return el && el.closest && el.closest('[data-gbadge]'); })) return;
    if(navQueued) return; navQueued = true;
    requestAnimationFrame(() => { navQueued = false; buildNav(); if(navBuilt) navRollUpBadges(); });   // at most once per frame
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}
