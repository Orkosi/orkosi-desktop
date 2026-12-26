'use strict';
// Orkosi v1. Intended to ship unchanged with Desktop. Offline, dependency-free.
// Only authored vocabulary and instructions can cross the prompt boundary.
const families = {
  ecommerce: 'shopper merchant|Compare options and buy',
  software: 'user admin|Try a workflow',
  information: 'reader editor|Find a reliable answer',
  marketplace: 'buyer seller operator|Match supply with demand',
  services: 'client provider|Request a quote',
  booking: 'guest host|Reserve a time',
  education: 'student instructor|Learn a skill',
  community: 'member moderator|Participate',
  portfolio: 'visitor creator|Evaluate work',
  nonprofit: 'donor volunteer|Support a cause',
};
// Each row groups trades with a common decision and its design lesson.
const groups = `
ecommerce|Keep size and fit guidance beside variant selection.|clothing:match measurements to cuts,shoes:convert sizes and choose width,lingerie:check band and cup,sportswear:filter by training activity,streetwear:preview collection drops,bridal wear:request a fitting,maternity wear:compare trimester fits,baby clothes:select by age and weight,swimwear:match separates,workwear:check protective ratings
ecommerce|Show scale and material details before the cart.|jewelry:compare stone settings,watches:inspect dial and movement,eyewear:try frame widths,handbags:see pocket capacity,hats:measure head circumference,belts:select waist range,scarves:inspect fabric drape,sunglasses:choose lens tint,wallets:compare card slots,luggage:check cabin limits
ecommerce|Pair pack size with unit price and delivery constraints.|coffee beans:choose grind and roast,tea shop:compare steeping times,chocolate:select cocoa percentage,wine:browse vintages,groceries:fill a repeat basket,meal kits:set servings per week,spices:check heat level,olive oil:compare harvest dates,pet food:match pet life stage,organic produce:build a seasonal box
ecommerce|Pair dimensions with an in-room view and delivery options.|furniture:check room clearance,lighting:compare lumens,rugs:preview floor coverage,bedding:match bed size,mattresses:choose firmness,curtains:calculate drop length,home decor:browse room sets,kitchenware:verify hob compatibility,tiles:estimate area with waste,office chairs:compare adjustment ranges
ecommerce|Make compatibility and included parts easy to compare.|electronics:compare ports,computer parts:check socket fit,phones:choose storage tier,cameras:compare sensor samples,headphones:inspect isolation modes,gaming gear:match console generation,car parts:filter by vehicle year,power tools:select battery platform,smart home:check hub requirements,audio equipment:compare output channels
ecommerce|Surface composition and usage before variant choices.|cosmetics:match shade swatches,skincare:build a routine,perfume:sample scent notes,soap:choose fragrance sensitivity,haircare:filter by hair texture,makeup:preview finishes,nail polish:compare dry time,supplements:review serving labels,candles:compare burn hours,essential oils:check dilution labels
ecommerce|Group by activity and narrow by skill or age.|toys:filter age guidance,board games:choose player count,sporting goods:match sport position,camping gear:compare packed weight,bicycles:select frame geometry,fishing gear:match line rating,art supplies:compare pigment swatches,yarn:calculate skeins,musical instruments:hear tone samples,sewing supplies:match needle gauge
ecommerce|Show format, preview and delivery next to purchase.|bookstore:select an edition,vinyl records:inspect pressing condition,art prints:choose border and frame,fonts:test sample characters,ebooks:check reader format,stock photos:review usage license,digital downloads:verify file requirements,sheet music:preview notation difficulty,stationery:personalize paper stock,gift cards:schedule recipient delivery
software|Show one record moving from intake to ownership.|crm:assign a contact,sales pipeline:move a deal stage,lead scoring:inspect score factors,helpdesk:triage ticket priority,customer support:resume a conversation,call center:route waiting callers,customer success:review renewal risks,live chat:transfer an active thread,ticketing:resolve overdue cases,contact management:merge duplicate contacts
software|Tie period totals to the transactions behind them.|accounting software:reconcile ledger entries,invoicing:send overdue reminders,payroll:approve a pay run,expense tracking:attach receipts,budgeting:set category limits,banking:review pending transfers,financial planning:compare goal scenarios,subscription billing:retry failed renewals,payments:trace settlement status,tax software:check filing milestones
software|Connect a trend to its segment and comparison window.|analytics:segment a funnel,business intelligence:drill into a region,web traffic:compare referrers,attribution:inspect touchpoints,conversion tracking:trace goal completions,ab testing:compare experiment variants,data visualization:map fields to axes,reporting:schedule a digest,forecasting:adjust forecast horizons,product metrics:inspect retention cohorts
software|Put status, last run and recovery together.|devops:trace deployment stages,continuous integration:inspect failed jobs,cloud hosting:compare resource usage,uptime monitoring:review outage history,error tracking:group related exceptions,log management:filter timestamp ranges,api management:inspect request quotas,database management:review slow queries,feature flags:stage a rollout,incident response:assign responders
software|Make permissions and pending review visible before changes.|identity management:manage user groups,password manager:organize vault entries,access control:review permission changes,compliance:collect control evidence,audit logs:trace actor history,privacy management:manage consent requests,risk management:rank risk owners,contract management:track renewal dates,document signing:locate missing signatures,policy management:confirm policy receipt
software|Organize work by assignee, deadline and blockers.|project management:inspect project dependencies,task manager:reorder priorities,team calendar:resolve schedule conflicts,time tracking:submit billable hours,kanban:limit work in progress,team collaboration:follow team mentions,resource planning:balance capacity,meeting notes:extract action items,whiteboard:group sticky notes,knowledge base software:review stale articles
software|Show a preview beside the editable source and save state.|website builder:preview breakpoints,graphic design:align layers,video editor:trim a timeline,photo editor:compare crops,podcast editor:cut speaker pauses,animation software:adjust keyframes,form builder:branch conditional fields,presentation software:reorder slides,prototyping:connect screen states,spreadsheet:inspect formula references
software|Show inputs and a review step before accepting generated work.|ai assistant:review suggested steps,chatbot:test conversation branches,image generator:compare output variations,writing assistant:accept phrasing edits,ai search:inspect cited passages,transcription:align speaker timestamps,translation software:compare language columns,voice synthesis:audition pacing,ai coding:review suggested changes,automation:simulate a trigger
software|Keep audience, preview and send state together.|email marketing:preview inbox rendering,social media management:queue channel posts,seo:group keyword opportunities,ad management:compare campaign spend,newsletter software:manage subscriber segments,affiliate tracking:trace referrals,marketing automation:test journey branches,survey software:inspect response distributions,content management:approve publication,brand management:find current assets
software|Prioritize exceptions and trace each to an affected item.|inventory:reorder low stock,warehouse management:assign picking routes,shipping software:compare carrier rates,logistics:track delayed consignments,fleet management:locate idle vehicles,procurement:approve purchase requests,manufacturing software:inspect line downtime,order management:split fulfillment,supply chain:trace supplier delays,point of sale:reconcile a till
software|Separate personal actions from administrative approvals.|human resources:update staff records,recruitment:move candidates,applicant tracking:review applications,employee onboarding:track setup tasks,performance reviews:submit feedback,shift scheduling:swap shifts,benefits management:compare plan enrollment,learning management:assign training,attendance:correct clock entries,employee engagement:review participation trends
software|Anchor activity to a goal and the next achievable step.|fitness tracker:log workout sets,habit tracker:mark daily streaks,meditation app:choose session length,sleep tracker:compare bedtime patterns,nutrition app:log meals,personal finance:categorize spending,reading tracker:save reading progress,journaling:find dated reflections,travel planner:reorder itinerary stops,language app:practice missed vocabulary
information|Label the beat, date and source beside each headline.|newspaper:scan front page priorities,news portal:follow live updates,magazine:browse issue spreads,business news:track sector changes,technology news:follow product releases,sports news:check match results,local news:filter by district,weather:compare hourly conditions,financial news:inspect market timelines,political news:follow election results
information|Expose a topic index and a clear reading path.|blog:browse recent posts,travel blog:map itinerary stops,food blog:find dishes by ingredient,fashion blog:browse seasonal looks,lifestyle blog:explore topic collections,parenting blog:filter by child age,newsletter:preview past issues,podcast:resume an episode,film reviews:hide spoilers,book reviews:compare editions reviewed
information|Pair search with examples and related topics.|documentation:choose a version,api docs:inspect endpoint parameters,help center:troubleshoot by symptom,knowledge base:follow related answers,encyclopedia:trace citations,dictionary:compare word senses,tutorials:resume instructions,faq site:expand a question,research archive:filter by publication year,open data:inspect dataset fields
information|Let readers filter by location and inspect an entry.|directory:filter nearby entries,business listings:compare opening hours,city guide:plan a walking route,restaurant guide:filter by cuisine,doctor directory:filter by specialty,school finder:compare catchments,trail guide:inspect elevation,event calendar:save dates,public transport:plan transfers,charging stations:check plug availability
information|Keep assumptions and units visible beside the result.|calculator:edit operands,mortgage calculator:compare payment schedules,unit converter:swap input units,currency converter:check timestamped rates,time zones:find meeting overlap,price comparison:compare delivered totals,product reviews:inspect test criteria,recipe site:scale portions,nutrition guide:compare serving sizes,benchmark database:filter hardware scores
marketplace|Keep condition, seller identity and total cost comparable.|used cars:compare mileage histories,secondhand fashion:inspect wear photos,collectibles:verify provenance,handmade goods:choose customizations,used books:compare edition condition,refurbished electronics:inspect refurbishment grades,vintage goods:filter by decade,antiques:review restoration notes,art marketplace:inspect medium and scale,auctions:track closing bids
marketplace|Pair availability with scope and a way to evaluate fit.|freelance marketplace:compare proposal milestones,job board:filter by work arrangement,tutors:match subjects and hours,caregivers:check care schedules,pet sitting:arrange a meet and greet,home services marketplace:compare job estimates,consultants:compare engagement scope,gig work:claim an open shift,mentors:match learning goals,creative talent:shortlist reels
marketplace|Keep map and list selection synchronized across filters.|real estate:compare floor plans,vacation rentals:check stay totals,car rental:choose pickup location,roommates:compare household preferences,office rental:compare desk capacity,equipment rental:inspect deposit terms,parking spaces:verify vehicle clearance,venue hire:review guest limits,boat rental:check skipper options,storage rental:compare unit volumes
marketplace|Show fulfillment terms beside each offer.|food delivery:build a delivery basket,grocery delivery:approve substitutions,ride sharing:confirm pickup pin,ticket resale:inspect seat location,wholesale marketplace:compare minimum quantities,local producers:arrange collection,app marketplace:review permissions,plugin marketplace:check version support,course marketplace:preview syllabus,domain marketplace:compare renewal fees
services|Lead with practice areas and explain the first consultation.|law firm:choose a practice area,accountant:organize filing documents,insurance broker:compare coverage exclusions,mortgage broker:prepare loan documents,financial advisor:choose advisory scope,business consulting:define project outcomes,tax advisor:check filing needs,notary:prepare identification,immigration consultant:select consultation language,wealth management:compare service models
services|Show service radius, job scope and estimate steps.|plumber:identify leak urgency,electrician:describe circuit needs,roofing:request roof inspection,landscaping:define garden area,cleaning:choose room count,pest control:identify pest type,painting contractor:estimate wall area,locksmith:request lock assistance,moving company:plan collection stops,hvac:select equipment type
services|Pair specialties with examples and a project inquiry.|design agency:compare identity projects,marketing agency:review campaign goals,web development:outline site scope,architecture firm:inspect building plans,interior design:compare room transformations,branding agency:review brand systems,pr agency:choose media services,production studio:scope a shoot,copywriting:select content format,translation agency:choose a language pair
services|Lead with capabilities and quote requirements.|construction:review build phases,engineering firm:check technical disciplines,industrial machinery:compare machine capacity,freight forwarding:specify freight dimensions,packaging:choose dielines,printing:request print proofs,solar installation:describe roof orientation,commercial cleaning:select cleaning frequency,security services:plan site coverage,recycling:check accepted materials
services|Route by need and explain what to bring.|auto repair:select vehicle symptoms,car wash:choose wash package,computer repair:describe hardware faults,phone repair:select damaged part,tailor:request alterations,dry cleaning:review garment care,appliance repair:identify model number,bike repair:select tune up,shoe repair:choose sole repair,watch repair:request movement inspection
booking|Show care options, practitioner and appointment availability together.|dentist:select treatment category,clinic:route by specialty,hospital:find a department,therapist:choose session format,physiotherapy:plan recurring visits,veterinarian:select pet species,optometrist:book an eye exam,dermatology:choose concern category,pediatrics:choose age group,chiropractor:select visit type
booking|Keep duration and staff choice visible while picking a slot.|salon:pair cut and color,barber:choose beard service,spa:bundle treatments,massage:choose pressure preference,yoga studio:filter class level,gym:book a trial,pilates:select equipment class,personal trainer:match coaching goals,dance studio:choose dance style,tattoo studio:request a design consultation
booking|Lead with menu, location and opening times.|restaurant:reserve by party size,cafe:check seating,bakery:preorder a pickup,pizzeria:customize toppings,brewery:choose tasting flights,food truck:locate today’s stop,sushi bar:choose counter seating,coffee shop:compare brewing methods,catering:estimate guest portions,bistro:check daily specials
booking|Expose date range, capacity and cancellation terms before confirmation.|hotel:compare room classes,hostel:choose a bunk,resort:compare board packages,campsite:select pitch facilities,bed and breakfast:review breakfast times,guesthouse:inspect shared facilities,glamping:compare tent amenities,lodge:check trail access,travel agency:request a custom itinerary,tour operator:select a departure
booking|Make date, location and admission options scannable.|conference:build a session agenda,concert:choose a seating zone,festival:compare pass days,cinema:choose a screening,theater:select a performance,museum:book timed admission,theme park:compare ride access,escape room:choose group difficulty,sports tickets:locate supporter sections,workshop:reserve materials
education|Connect curriculum to entry requirements and application dates.|university:compare degree tracks,college:check transfer credits,primary school:check enrollment zones,high school:compare subject pathways,preschool:book a visit,music school:choose instrument tuition,driving school:compare driving packages,language school:assess language level,bootcamp:compare cohort dates,trade school:check apprenticeship requirements
education|Use a sample lesson to explain level and progression.|online course:preview module order,coding lessons:run a sample exercise,math tutoring:match grade level,test prep:take a diagnostic,cooking classes:choose a menu class,art classes:select a medium,photography course:check camera prerequisites,professional certification:verify exam eligibility,continuing education:track credit hours,homeschool:plan weekly units
education|Organize materials by subject and learning stage.|library:reserve a title,science center:find hands on exhibits,educational games:choose a challenge,flashcards:review due cards,lesson plans:filter by lesson duration,study guides:find revision topics,virtual classroom:join a session,exam practice:review missed answers,student portal:check assignment deadlines,research institute:browse research groups
community|Lead with active discussions and visible participation rules.|forum:follow a thread,social network:manage feed visibility,developer community:find unresolved questions,gaming community:join a squad,fan club:follow announcements,book club:vote on next title,parent network:find age peers,neighborhood group:follow local notices,support group:review group confidentiality,alumni network:find a graduating class
community|Surface the next gathering and membership requirements.|sports club:join a roster,running club:choose pace group,cycling club:inspect route difficulty,professional association:compare member benefits,chamber of commerce:find business events,coworking:reserve a desk,makerspace:book tool training,church:find service times,meetup:confirm attendance,student union:find campus societies
community|Let members discover contributions and report problems.|photo sharing:browse albums,video sharing:queue videos,music streaming:save playlists,livestreaming:check live schedules,recipe sharing:submit variations,travel community:share route tips,dating:manage match visibility,artist network:follow exhibitions,open source:find contribution tasks,citizen science:submit observations
portfolio|Sequence projects by brief, process and finished work.|photographer:inspect contact sheets,illustrator:filter illustration styles,graphic designer:compare print applications,product designer:trace interaction decisions,architect:inspect site context,interior designer:explore material palettes,fashion designer:browse collections,artist:inspect exhibition history,sculptor:view multiple angles,animator:play a motion reel
portfolio|Lead with a representative sample and booking contact.|musician:sample tracks,band:check tour dates,dj:preview a mix,actor:view casting clips,model:compare looks,filmmaker:watch scene excerpts,voice actor:audition voice ranges,comedian:watch a set,dancer:view choreography,public speaker:compare talk topics
portfolio|Connect selected work to the creator's role and contact.|developer portfolio:inspect shipped projects,resume:scan career milestones,author:browse published titles,journalist:filter by byline,researcher:inspect publications,writer:sample excerpts,designer portfolio:trace case studies,personal website:find current activities,creative director:review creative credits,chef:browse signature dishes
nonprofit|Explain the need and show how support is allocated.|charity:choose recurring support,animal rescue:review adoption steps,food bank:find drop off points,disaster relief:check urgent needs,homeless shelter:locate intake hours,medical foundation:explore funded studies,education fund:sponsor supplies,refugee support:find language support,hunger relief:sponsor meals,humanitarian aid:follow response updates
nonprofit|Pair local impact with a concrete way to participate.|conservation:map protected areas,climate action:join local actions,community garden:claim a plot,beach cleanup:select cleanup zone,wildlife rescue:report an injured animal,historic preservation:explore restoration phases,arts foundation:sponsor a program,public radio:support a broadcast,tree planting:choose planting days,ocean protection:track coastal projects
nonprofit|Link the mission to a transparent action and its status.|advocacy:contact representatives,petition:review signature goal,crowdfunding:compare pledge tiers,fundraising:create a team,civic engagement:find consultations,human rights:explore case updates,voter education:check voting dates,volunteer network:match available shifts,accessibility initiative:report a barrier,grant foundation:check grant eligibility
`;
const surfaces = ['landing', 'dashboard', 'onboarding', 'section', 'component'];
const types = groups
  .trim()
  .split('\n')
  .flatMap((row) => {
    const [family, lesson, names] = row.split('|');
    const [roles] = families[family].split('|');
    return names.split(',').map((pair) => {
      const [subtype, intent] = pair.split(':');
      return {
        id: subtype.replaceAll(' ', '-'),
        family,
        subtype,
        intent,
        roles: roles.split(' '),
        surfaces,
        lesson,
      };
    });
  });
const surfaceRules = {
  component: [
    /\b(component|button|dropdown|modal|dialog|accordion|date ?picker|toggle|input|widget|tabs|form|card|componente|botao)\b/,
    'Keep token and keyboard conventions. Show focus, disabled and error states locally.',
  ],
  section: [
    /\b(section|hero|footer|header|navbar|banner|pricing table|testimonials|secao|rodape)\b/,
    'Change only the requested region. Preserve surrounding rhythm and verify narrow widths.',
  ],
  onboarding: [
    /\b(onboarding|wizard|signup|sign up|getting started)\b/,
    'Ask for the minimum to complete a first action. Show progress and preserve answers on back.',
  ],
  dashboard: [
    /\b(dashboard|admin panel|control panel|back office|painel|workspace)\b/,
    'Lead with actionable exceptions. Keep filters on drill-down and provide empty, loading and retry states.',
  ],
  landing: [
    /\b(landing|homepage|home page|marketing page|checkout page|website)\b/,
    'Lead with the offer, show one useful example and put the primary action beside it.',
  ],
};
const signals = {
  marketplace: /\b(marketplaces?|two sided|multi vendor|buyers?|sellers?|vendedor|comprador)\b/,
  software: /\b(software|saas|app|platform)\b/,
  ecommerce: /\b(e commerce|ecommerce|store|shop|loja|checkout|cart|online shopping)\b/,
  information: /\b(information|informational|news|wiki|articles)\b/,
  portfolio: /\b(portfolio|showcase)\b/,
  nonprofit: /\b(nonprofit|non profit|donations)\b/,
  booking: /\b(bookings?|appointments?|reservations?)\b/,
  community: /\b(community|members)\b/,
  education: /\b(education|courses|elearning)\b/,
  services: /\b(services|agency)\b/,
};
const aliases = {
  'loja de roupa': 'clothing',
  'loja de sapatos': 'shoes',
  restaurante: 'restaurant',
  padaria: 'bakery',
  dentista: 'dentist',
  imobiliaria: 'real-estate',
  cabeleireiro: 'salon',
  'fashion store': 'clothing',
  'shoe store': 'shoes',
  'clothes store': 'clothing',
  jewellery: 'jewelry',
  'jobs board': 'job-board',
  'online learning': 'online-course',
  'e learning': 'online-course',
};
// Original guidance abstracted from reviewed previews. No record text or references travel with it.
const observed = {
  landing: {
    shoes: 'Separate a large detail view from a uniform comparison grid. Keep labels off the footwear.',
    fonts: 'Hold specimen size constant when comparing faces. Let users switch scripts independently.',
    'ai-assistant': 'Emphasize the active step in a product demo by lowering the contrast of peripheral decoration.',
    festival: 'Give dates a solid reading surface separate from event artwork.',
    'virtual-classroom': 'Label demo paths by audience so teaching and administrative staff can self-select.',
    'applicant-tracking':
      'Place a short category label ahead of the benefit and reserve a quiet photo area for the demo action.',
    gym: 'Keep the booking action clear of both the athlete silhouette and display lettering.',
    cafe: 'Check contrast over the full range of image crops and keep location access visible.',
  },
  dashboard: {
    analytics: 'Expose active filters beside paired time and ranking views with a shared summary.',
    hospital: 'Separate staffing from service volume. Repeat units and time ranges on each drill-down.',
  },
};
const marketActions = {
  buyer: 'Compare offers, review total cost and contact the seller.',
  seller: 'Edit listings, check availability and fulfill incoming orders.',
  operator: 'Prioritize disputes, review evidence and record moderation decisions.',
};
const clean = (value) =>
  typeof value === 'string'
    ? value
        .slice(0, 4096)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
    : '';
function matchType(text) {
  const padded = ' ' + text + ' ';
  const contains = (term) => padded.includes(' ' + term + ' ') || padded.includes(' ' + term + 's ');
  const hits = types.filter((t) => contains(t.subtype));
  for (const [term, id] of Object.entries(aliases))
    if (!hits.length && contains(term)) hits.push(types.find((t) => t.id === id));
  const distinct = [...new Set(hits)].filter(
    (t) => !hits.some((other) => other !== t && (' ' + other.subtype + ' ').includes(' ' + t.subtype + ' ')),
  );
  return distinct;
}
function selectLessons({ query, surface, role, typeId } = {}) {
  const text = clean(inferenceWords(query));
  const matches = matchType(text);
  const prior = types.find((t) => t.id === typeId);
  // Checkout alone belongs to the current stay. A store, cart or other explicit switch still wins.
  const signalsText = prior?.id === 'hotel' ? text.replace(/\bcheck ?out\b/g, ' ') : text;
  const inferred = Object.keys(signals).find((key) => signals[key].test(signalsText));
  const fallback = typeof typeId === 'string' && Object.hasOwn(families, typeId) ? typeId : null;
  const changed = inferred && inferred !== prior?.family;
  const candidate = matches.length === 1 ? matches[0] : matches.length || changed ? null : prior;
  const type = inferred === 'marketplace' && candidate?.family !== 'marketplace' ? null : candidate;
  const family =
    (signals.marketplace.test(text) ? 'marketplace' : type?.family) ||
    (matches.length
      ? matches.every((t) => t.family === matches[0].family)
        ? matches[0].family
        : null
      : inferred || fallback) ||
    'general';
  const roles = families[family]?.split('|')[0].split(' ') || [];
  // A role inside the business name (e.g. student portal) is not an audience instruction.
  const audience = type ? text.replaceAll(type.subtype, ' ') : text;
  const requested = roles.filter((r) => new RegExp('\\b' + r + 's?\\b').test(audience));
  if (
    !requested.length &&
    type?.id === 'hotel' &&
    /\b(reception|receptionist|front desk|hotel staff|room departures)\b/.test(text)
  )
    requested.push('host');
  const view =
    Object.keys(surfaceRules).find((s) => surfaceRules[s][0].test(audience)) ||
    (surfaces.includes(surface) ? surface : 'landing');
  const defaultRole = family === 'marketplace' || view === 'dashboard' ? 'general' : roles[0] || 'general';
  const actor =
    requested.length === 1 ? requested[0] : requested.length ? 'general' : roles.includes(role) ? role : defaultRole;
  const action =
    family === 'marketplace'
      ? marketActions[actor] || 'Separate discovery, listing management and moderation by permission.'
      : families[family]?.split('|')[1];
  const id = type?.id || family;
  const brief = [
    'Design lessons (v1)',
    '[' + id + ' / ' + actor + ' / ' + view + ']',
    'Use only where relevant. Respect the brief and existing design. Invent no facts or features.',
    (!type || family === 'marketplace') && action,
    type &&
      family !== 'marketplace' &&
      (type.id === 'hotel' && actor === 'host'
        ? 'Group arrivals and departures by time. Show room readiness beside each stay and confirm checkout before closing it.'
        : 'Help visitors ' + type.intent + '.'),
    type &&
      family === 'marketplace' &&
      (actor === 'buyer' || actor === 'general') &&
      'Help buyers ' + type.intent + '.',
    type && family === 'marketplace' && actor === 'seller' && 'Supply the details buyers need to ' + type.intent + '.',
    type && family === 'marketplace' && actor === 'operator' && 'Audit the information needed to ' + type.intent + '.',
    type && observed[view]?.[type.id],
    type?.lesson,
    surfaceRules[view][1],
  ]
    .filter(Boolean)
    .join('\n');
  return {
    version: 1,
    typeId: id,
    family,
    role: actor,
    surface: view,
    basis: type ? (observed[view]?.[type.id] ? 'reviewed' : 'authored') : family === 'general' ? 'general' : 'family',
    brief,
  };
}
const heading = /Design lessons \(v1\)\n\[([a-z0-9-]+) \/ ([a-z]+) \/ ([a-z]+)\]/;

// Reconstruct from the closed vocabulary only to recognize generated text.
// Never use a pasted or clipped header as the current request's context.
function canonical(match) {
  return selectLessons({ typeId: match[1], role: match[2], surface: match[3] });
}

function inferenceWords(query) {
  if (typeof query !== 'string') return '';
  let remaining = query
    .slice(0, 4096)
    .replace(/\r\n/g, '\n')
    .replace(/Design lessons \(v1\)\n\[[a-z0-9 /-]*$/, '');
  let words = '';
  for (let match; (match = heading.exec(remaining));) {
    words += remaining.slice(0, match.index) + ' ';
    remaining = remaining.slice(match.index + match[0].length);
    const { brief } = canonical(match);
    if (!brief.startsWith(match[0])) continue;
    // Strip only identical generated lines. Keep user instructions following a cut.
    for (const line of brief.split('\n').slice(2)) {
      const next = '\n' + line;
      if (next.startsWith(remaining)) {
        remaining = '';
        break;
      }
      if (!remaining.startsWith(next)) break;
      remaining = remaining.slice(next.length);
    }
  }
  return words + remaining;
}

function parseContext(brief) {
  if (typeof brief !== 'string') return {};
  const text = brief.replace(/\r\n/g, '\n');
  const match = heading.exec(text);
  if (!match) return {};
  const selected = canonical(match);
  if (!text.startsWith(selected.brief, match.index)) return {};
  const { typeId, role, surface } = selected;
  return { typeId, role, surface };
}
module.exports = { selectLessons, parseContext, types: structuredClone(types) };
