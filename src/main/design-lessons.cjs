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
const legacy = {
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
// Static previews support layout suggestions, never claims about the product.
// Each key fixes a surface, business and audience. No evidence is loaded at runtime.
// Group entries by surface and role, like the workflow groups above.
const reviewed = new Map();
for (const row of `
dashboard|admin|attendance:Align daily exceptions with the corresponding dates. Provide a text key for shift and absence marks.|contact-management:Give each vendor a named detail link. Separate account lookup from approval and show currency on totals.|employee-engagement:Pair scores with dates and response coverage. Protect confidentiality when a segment has too few responses.
dashboard|admin|employee-onboarding:Keep approval state separate from completion. Identify who handles a rejected request that remains open.|feature-flags:Pair environment and enabled state with each rollout control. Explain which audience the percentage covers.|knowledge-base-software:Keep author, change rationale and page count visible with the comparison and review decision.
dashboard|admin|manufacturing-software:Keep targets visible for each production line. Use a common downtime unit across shift comparisons.|order-management:Connect a negative amount to its original delivery and give returns a separate marker from draft status.|resource-planning:Keep resource labels aligned with time slots. Identify occupied intervals with text inside the blocks.
dashboard|admin|subscription-billing:Distinguish scheduled renewals from retained records. Use matching status definitions on totals and rows.|team-calendar:Span each absence across its dates and make its explanation available to keyboard users.
dashboard|buyer|art-marketplace:Pair title and thumbnail with the order identifier. Separate payment progress from delivery progress.|used-books:Use separate inputs for edition and condition and show recent requests beside the entry area.
dashboard|client|tax-advisor:Put pending client work first and link the requested document directly to its filing deadline.|wealth-management:Put valuation time and currency beside quotes. Separate individual prices from aggregate holdings.
dashboard|guest|gym:Repeat the week range on the training calendar and load chart so visits and volume can be read together.
dashboard|host|barber:Use one date heading for the appointment list and staff capacity so both refer to the same day.|coffee-shop:List drinks on the vertical axis so long names stay readable. Keep the date range above the sales breakdown.|concert:Offer a performance filter and repeat date and venue together when reviewing an event change.
dashboard|host|hospital:Keep staffing and patient activity in separate groups. Caption each trend with the period and unit.|personal-trainer:Flag absent training logs separately from recorded zeros and tie each warning to its target.|physiotherapy:Associate session controls with booked slots only. Separate note editing from releasing a slot.
dashboard|host|spa:Separate access to work tools from today's duty status. Show the upcoming shift on rest days.|tattoo-studio:Align duration and finishing time. Give schedule changes more prominence than removal.|therapist:Separate missing session notes from billing work and label each deferral with a specific interval.
dashboard|host|tour-operator:Rank offers by remaining time and preserve price and expiry information when a photo is missing.
dashboard|instructor|bootcamp:Group open places and local session time with cohort controls. Move the course overview below.|lesson-plans:Mark revised activities in the plan and place the updated time total beside the proposed changes.
dashboard|merchant|audio-equipment:Align catalog photos and stock actions. Move destructive account controls away from routine inventory tasks.|car-parts:Align the part identifier, compatible vehicle and stock balance. State which rows an export includes.|stationery:Identify the active store before showing its order queue. Keep store creation outside daily catalog work.
dashboard|operator|grocery-delivery:Give a failed refresh a retry action distinct from a genuinely clear dispatch queue.|home-services-marketplace:Show provider and service together. Keep the selected booking stage visible while examining cancellations.|venue-hire:Pair each venue with local start and duration. Identify the currency for each charge across locations.
dashboard|provider|accountant:Keep the source credit note beside the reversal and align both sides of the journal for reconciliation.|auto-repair:Put technician, job stage and invoice state on each repair row. Label the reporting period above totals.|car-wash:Compare booked and completed washes as distinct series. Keep current status with each row action.
dashboard|provider|cleaning:Show connection recovery in place of unavailable booking counts. Reserve zero for confirmed empty results.|financial-advisor:Keep recipient and fund visible at confirmation. Distinguish unsent drafts from delivery records.
dashboard|seller|collectibles:Separate estimated profit on available items from completed sales. Remove duplicate all-time comparisons.|course-marketplace:Show enrollment alongside score and label courses without ratings separately from poorly rated ones.|freelance-marketplace:Align bid price and delivery time with the original terms. Place withdrawal behind a deliberate confirmation.
dashboard|student|coding-lessons:Keep upcoming reviews above history. Group difficulty, prior attempts and next practice date by problem.|educational-games:Leave unlock requirements readable on unavailable rewards and identify the challenge that earns each one.|exam-practice:Group test length, item count and pass criteria by the start action. Label untouched tests as pending.
dashboard|student|flashcards:Indent nested decks and identify totals that include them. Separate items due from completed study.|test-prep:Show overdue work first and compare estimated effort with days left before the exam.
dashboard|user|accounting-software:Arrange common entries by incoming and outgoing funds. Explain the effect of each document choice.|analytics:Use shared filters for the time series and product ranking. Show the selected scope above both.|continuous-integration:Anchor the selected job beside its output. Distinguish retrying one stage from rerunning the pipeline.
dashboard|user|conversion-tracking:Give each funnel stage a visitor count and label rates relative to entry separately from the prior stage.|customer-success:Show cohort size with retention rates. Separate historical movement from proposed customer contact.|error-tracking:Separate occurrence count from people affected and caption small trend lines with a readable status.
dashboard|user|inventory:Label the baseline for each growth figure. Leave room around chart dates for floating controls.|kanban:Mark the current board view. Group analysis separately so choosing a view leaves the active task visible.|language-app:Label the population behind mastery scores and give vocabulary entry a stable place outside the results list.
dashboard|user|lead-scoring:Place the grade beside its numeric score and include a dated explanation of the main contributing factor.|learning-management:When no exam is live, show the next opening time and where to check entry requirements.|marketing-automation:Put the time window beside any zero count. Distinguish campaign publication from audience eligibility.
dashboard|user|nutrition-app:Put portion examples beside meal entry. Keep submission reachable above the keyboard and fixed navigation.|password-manager:Identify folder and entry above masked fields. Keep disclosure separate from routine navigation.|point-of-sale:Anchor the amount due and change beside editable quantities. Distinguish payment from receipt printing.
dashboard|user|product-metrics:Use matching feature labels on adoption and failure charts. Compare errors relative to usage.|reporting:Identify incomplete periods on totals and pair dense category plots with a readable breakdown.|sales-pipeline:Display owner and time in stage on each deal. Maintain stage headings when the board scrolls.
dashboard|user|shipping-software:Pair each exception count with its shipment volume. Show outstanding units beside the quantity assigned.|survey-software:Label whether percentages count people or choices and display both totals for multiple responses.|warehouse-management:Mark subtotals that include nested bins. Show the scope choice beside the location tree to prevent double counting.
landing|admin|benefits-management:Give plan comparison a direct quote path and place optional advice beside it with lower emphasis.
landing|buyer|creative-talent:Introduce both sides of the collaboration beside a sample project. Give hiring teams their own entry point.|freelance-marketplace:Pair a prominent search with example skills. Follow the first match with a short explanation of hiring steps.|grocery-delivery:Keep delivery terms near the basket example and put unit cost beside each discount.
landing|buyer|office-rental:Show headcount and available viewing times beside the interior photo with a separate tour action.
landing|client|branding-agency:Match each hiring challenge to a project example with the same short label so clients can scan by need.|hvac:Route home and commercial requests separately. Put service hours next to the contact number.|packaging:Keep the box orientation stable from the quote example to the style options, then collect measurements.
landing|client|printing:Show the order cutoff beside the delivery estimate. Let visitors choose a print format before requesting a price.
landing|donor|arts-foundation:Use display lettering for the mission only. Give program listings plain headings and short joining instructions.|medical-foundation:Provide distinct routes for seeking care and making a contribution above the campaign image.
landing|guest|cafe:Put directions on a stable contrast surface so a change of coffee photography cannot hide the route.|concert:Keep performance details outside posters. Offer artist and date search beside the schedule.|escape-room:Carry a clue from the opening scene into the premise. Group capacity, venue and date near booking.
landing|guest|festival:Reserve a clean band for dates and venue so illustrations can change without hiding the schedule.|guesthouse:Reserve clear space around the availability action and put property details on a predictable background.|gym:Reserve a clear corner for trial booking and keep headlines out of the athlete's movement path.
landing|guest|resort:Use an overview to orient visitors to rooms and shoreline. Keep the destination name legible over the crop.|therapist:Place contact details beside the program name. Offer a readable program index outside any rotating feature.
landing|member|coworking:Pair membership options with everyday activities. Separate member access from joining.|developer-community:Place a labeled code example beside community signup. Keep commercial inquiries visually secondary.|gaming-community:Show one conversation at two device sizes. Separate installation from access for existing players.
landing|member|open-source:Show a minimal result beside the setup command. Name example tabs by the task each solves.|support-group:Give the help route a fixed position above dated announcements so it stays easy to find as news changes.
landing|reader|parenting-blog:Combine topic and age labels on featured articles and offer shortcuts to related parenting questions.|recipe-site:Offer an equipment shortcut beside the featured dish. Put the appliance name under each recipe thumbnail.|technology-news:Put headlines on a quiet field beside the artwork and keep topic links visible beyond featured articles.
landing|reader|tutorials:Introduce the finished result, then show required equipment and a direct route to lesson one.
landing|shopper|baby-clothes:Introduce an outfit before individual pieces and identify collections by age range.|belts:Use the buckle close-up to orient a hole-spacing diagram beside the length selector.|digital-downloads:Make search the first clear action. Attach format, size and usage terms to every file result.
landing|shopper|essential-oils:Give each blend a text identifier alongside its color and align ingredients under equal-size bottle views.|fonts:Compare typefaces with identical sample text and size. Put weight and script choices above the proof.|handbags:Show how a bag sits when worn. Align strap drop and body measurements beneath the product views.
landing|shopper|headphones:Show ear coverage from the side. Align battery life and control details below each finish.|lighting:Show each setting in the same room and pair every symbol with a readable mode name.|luggage:Show scale against a traveler before comparing bags. Align cabin measurements under consistently framed cases.
landing|shopper|maternity-wear:Follow an active pose with close views showing how fit adjusts as the garment is worn.|musical-instruments:Connect each labeled instrument control to a specific playing technique. Caption audio samples for silent browsing.|olive-oil:Carry the harvest and variety from the grove image to each bottle, with comparable unit pricing.
landing|shopper|rugs:Use the same furniture as a scale reference across room photos and caption each rug with its dimensions.|shoes:Use a close view to show construction, then line up pairs at one scale with captions below.|sunglasses:Compare tints on matching front views and repeat their names on outdoor examples.
landing|shopper|tiles:Connect a finish swatch to a room-scale installation and put the sample action beside the swatch.|vinyl-records:Use consistent cover crops below a highlighted release. Put preorder status and dates beneath the artwork.|workwear:Pair a working pose with a fastening close-up and use that detail to introduce material choices.
landing|shopper|yarn:Link a strand close-up to a finished example. Keep buying yarn distinct from choosing a pattern.
landing|student|art-classes:Show a beginner outcome in the chosen medium beside a clear route to the introductory session.|coding-lessons:Follow a sample project with course choices labeled by learner age and what they will build.|language-school:Separate trial lessons from general inquiries and use consistent action names across the page.
landing|student|math-tutoring:Lead with a short worked example at the intended level and place the tutor profile nearby.|science-center:Make exhibition dates as easy to find as the title. Give audio and navigation their own clear area.|test-prep:Show how a practice result informs study choices. Distinguish a sample attempt from paid enrollment.
landing|student|virtual-classroom:Name each audience at the demo entrance. Keep the product preview separate from any adoption figures.
landing|user|ai-assistant:Keep the example task legible inside the device frame. Give install choices less emphasis than the active step.|applicant-tracking:Identify the hiring tool above the promise. Reserve uncluttered space beside the team image for a demo link.|brand-management:Keep the subject fixed while comparing treatments. Identify the selected brand variant beside the image.
landing|user|continuous-integration:Pair one setup step with an example run history. Write the outcome beside each commit.|error-tracking:Use the same timestamp and severity label on a chart peak and its example error report.|journaling:Match the selected calendar day to a dated entry. Give any walkthrough its own labeled play action.
landing|user|learning-management:Use one course to compare phone and desktop views. Distinguish a guided tour from school setup.|reading-tracker:Use a small shelf to introduce the catalog, then show how a reading target relates to saved books and notes.
landing|visitor|architect:Keep building lines unobstructed. Group project title, place and year in a compact caption.|creative-director:Keep navigation away from overlapping photography. State the director's contribution beside the featured project.|designer-portfolio:Limit cropped typography to decoration. Give the work index a complete, readable heading of its own.
landing|visitor|developer-portfolio:Offer a text project index beside the showreel so browsing never requires playback.|researcher:Use a research motif for orientation and place publications beside the investigator's identity.
landing|volunteer|ocean-protection:Divide the cause and the participation options with a coastal image. Put a concrete volunteer task within reach.|volunteer-network:Set the mission and milestone on a plain field before the project history. Keep fine lettering off the photograph.
`
  .trim()
  .split('\n')) {
  const [view, role, ...items] = row.split('|');
  for (const item of items) {
    const colon = item.indexOf(':');
    reviewed.set(view + ' ' + item.slice(0, colon) + ' ' + role, item.slice(colon + 1));
  }
}

// These display decisions also apply without a specified dashboard persona.
// Privileged workflows and marketplace actions always require the matching role.
const neutral = new Set(
  'analytics hospital coffee-shop attendance sales-pipeline resource-planning inventory survey-software shipping-software conversion-tracking customer-success product-metrics error-tracking reporting'.split(
    ' ',
  ),
);
function reviewedLesson(type, actor, view) {
  if (!type) return;
  const key = view + ' ' + type.id + ' ';
  if (view === 'dashboard' && actor === 'general' && neutral.has(type.id)) {
    return type.roles.map((role) => reviewed.get(key + role)).find(Boolean);
  }
  return reviewed.get(key + actor);
}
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
  if (!text) return [];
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
function workflow(type, actor) {
  if (type.family === 'marketplace') {
    const prefix =
      actor === 'seller'
        ? 'Supply the details buyers need to '
        : actor === 'operator'
          ? 'Audit the information needed to '
          : 'Help buyers ';
    return prefix + type.intent + '.';
  }
  if (type.id === 'hotel' && actor === 'host')
    return 'Group arrivals and departures by time. Show room readiness beside each stay and confirm checkout before closing it.';
  return 'Help visitors ' + type.intent + '.';
}

// The caller negotiates the reader version separately from untrusted task fields.
// Missing, old or unknown capabilities must keep the original writer byte-for-byte.
const reviewedVersion = 2;
function selectLessons(input = {}, peer) {
  return select(input, peer?.reviewedVersion !== reviewedVersion);
}
function select({ query, surface, role, typeId }, previous) {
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
  // The target of a switch takes precedence over the role being replaced.
  const target = audience.match(
    /\b(?:switch|change|move) (?:from \w+ )?to (?:the |a |an )?(\w+)|\b(?:make it |make this )?for (\w+) instead\b/,
  );
  const explicit = roles.find((r) => [r, r + 's'].includes(target?.[1] || target?.[2]));
  const requested = explicit ? [explicit] : roles.filter((r) => new RegExp('\\b' + r + 's?\\b').test(audience));
  if (
    !requested.length &&
    type?.id === 'hotel' &&
    /\b(reception|receptionist|front desk|hotel staff|room departures)\b/.test(text)
  )
    requested.push('host');
  const scope = audience.match(
    /\b(?:switch|change|move) (?:from \w+ )?to (?:the |a |an )?(?:\w+ )?(dashboard|landing page|home page|section|component|button|onboarding)\b/,
  );
  const view =
    (scope && Object.keys(surfaceRules).find((s) => surfaceRules[s][0].test(scope[1]))) ||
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
  const lesson = previous ? legacy[view]?.[type?.id] : reviewedLesson(type, actor, view);
  const specific = lesson && !previous;
  const brief = [
    'Design lessons (v1)',
    '[' + id + ' / ' + actor + ' / ' + view + ']',
    'Use only where relevant. Respect the brief and existing design. Invent no facts or features.',
    !specific && (!type || family === 'marketplace') && action,
    type && (!specific || (view === 'landing' && family !== 'marketplace')) && workflow(type, actor),
    lesson,
    !specific && type?.lesson,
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
    basis: type ? (lesson ? 'reviewed' : 'authored') : family === 'general' ? 'general' : 'family',
    brief,
  };
}
const heading = /Design lessons \(v1\)\n\[([a-z0-9-]+) \/ ([a-z]+) \/ ([a-z]+)\]/;

// Reconstruct from the closed vocabulary only to recognize generated text.
// Never use a pasted or clipped header as the current request's context.
function recognized(match, text) {
  const input = { typeId: match[1], role: match[2], surface: match[3] };
  for (const previous of [false, true]) {
    const result = select(input, previous);
    if (result.brief.startsWith(match[0]) && text.startsWith(result.brief)) return { result };
  }
  return {};
}

// Only transform prose. Preserve fenced examples, quoted lines, and multiline
// string literals containing guidance, including their original line endings.
function outsideLiterals(text, transform) {
  let start = 0,
    result = '',
    fence = '',
    quote = '';
  for (const match of text.matchAll(/[^\n]+\n?|\n/g)) {
    let literalStart = match.index;
    const line = match[0].trimEnd();
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && !marker[2] && marker[1].startsWith(fence)) fence = '';
    } else if (quote) {
      if (line.endsWith(quote)) quote = '';
    } else if (marker) fence = marker[1];
    else if (!/^\s*>/.test(line)) {
      const opener = /([“‘"'`])(?=Design lessons \(v1\)|## UI defaults v1|$)/.exec(line);
      if (!opener || (!line.slice(opener.index + 1) && !/^\s*["'`“‘]$/.test(line))) continue;
      literalStart += opener.index;
      quote = { '“': '”', '‘': '’' }[opener[1]] || opener[1];
    }
    if (start < literalStart) result += transform(text.slice(start, literalStart));
    const end = match.index + match[0].length;
    result += text.slice(literalStart, end);
    start = end;
  }
  return result + (start < text.length ? transform(text.slice(start)) : '');
}

// Return active canonical blocks in encounter order, with no change to the
// remaining owner bytes. A caller can reconcile the entire list in one pass.
function splitLessons(value) {
  const blocks = [];
  const words = outsideLiterals(typeof value === 'string' ? value : '', (part) => {
    let offset = 0,
      result = '';
    for (const m of part.matchAll(/Design lessons \(v1\)\r?\n\[[a-z0-9-]+ \/ [a-z]+ \/ [a-z]+\]/g)) {
      const sample = part.slice(m.index, m.index + 540).replace(/\r\n/g, '\n');
      const header = heading.exec(sample);
      if (!header) continue;
      const item = recognized(header, sample).result;
      if (!item) continue;
      const { brief } = item;
      result += part.slice(offset, m.index);
      blocks.push(brief);
      offset = m.index;
      const lines = brief.split('\n');
      for (let i = 1; i < lines.length; i++) offset = part.indexOf('\n', offset) + 1;
      offset += lines.at(-1).length;
    }
    return result + part.slice(offset);
  });
  return { words, blocks };
}

// Inference only. One edited line invalidates a replay, but the other exact
// catalogue lines must not turn a shoe photo into a construction business.
function inferenceWords(query) {
  if (typeof query !== 'string') return '';
  if (!query.slice(0, 4096).includes('Design lessons (v1)') && !/[`~>]/.test(query.slice(0, 4096))) return query;
  let words = '';
  outsideLiterals(query.slice(0, 4096), (part) => {
    const lines = part.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = heading.exec(lines[i] + '\n' + lines[i + 1]);
      if (!m) {
        words += ' ' + lines[i];
        continue;
      }
      words += ' ' + lines[i].slice(0, m.index);
      const input = { typeId: m[1], role: m[2], surface: m[3] };
      words += ' ' + lines[i + 1].slice(m[0].split('\n')[1].length);
      i++;
      const candidates = [select(input, true), select(input, false)].filter((x) => x.brief.startsWith(m[0]));
      if (!candidates.length) continue;
      const generated = candidates.flatMap((x) => x.brief.split('\n').slice(2));
      for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
        if (lines[j].includes('Design lessons (v1)')) break;
        if (generated.includes(lines[j]) || (j === lines.length - 1 && generated.some((x) => x.startsWith(lines[j]))))
          lines[j] = '';
      }
    }
    return part;
  });
  return words.replace(/Design lessons \(v1\)\s*\[[a-z0-9 /-]*$/, '');
}

function matchedBrief(text) {
  return splitLessons(text).blocks[0] || '';
}
function parseContext(text) {
  const brief = matchedBrief(text);
  if (!brief) return {};
  const [, typeId, role, surface] = heading.exec(brief);
  return { typeId, role, surface };
}
module.exports = {
  selectLessons,
  parseContext,
  matchedBrief,
  reviewedVersion,
  types: globalThis.structuredClone(types),
  outsideLiterals,
  splitLessons,
};
