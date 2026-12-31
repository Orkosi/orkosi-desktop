'use strict';

// Treat access as a condition on an action. "No login" must not suppress
// the verb, while a login required later must not gate a prior public step.
const guestClause =
  /\b(?:(?:(?:you|they|visitors?|users?) )?(?:never|do not|don't) (?:need|have) to (?:register|sign up|log in|sign in)|(?:no|without) (?:a |an )?(?:registration|account|log[ -]?in|sign[ -]?(?:in|up))(?: (?:is )?(?:required|needed|necessary))?)\b/g;
function accessStep(text) {
  if (text.search(guestClause) >= 0) return 'guest';
  if (
    /\b(?:company|work|staff|corporate|institutional|employer|existing|school) (?:credentials|password|account|login|identity|sso)\b|\b(?:sso|single sign.on|issued credentials)\b/.test(
      text,
    )
  )
    return 'private';
  if (
    /\b(?:must|need to|have to|required to|first) (?:create|open|make|register for) (?:an? |their )(?:[a-z]+ ){0,2}account\b|\b(?:must|need to|have to) (?:register|sign up)\b/.test(
      text,
    )
  )
    return 'register';
  return '';
}

// Preserve the order of explicitly stated verbs. Only a fixed vocabulary
// can reach the instruction. Names, field values and examples stay in facts.
function explicitSteps(text, section) {
  const visual = section ? 'In the requested section, ' : 'In the first view, ';
  function instruction(target, detail, guard, route = 'detail') {
    return {
      typeId: route === 'catalogue' ? 'ecommerce' : 'information',
      role: route === 'catalogue' ? 'shopper' : 'reader',
      target,
      route,
      direction:
        visual +
        detail +
        ' ' +
        guard +
        ' Keep the exact subject and audience from the description. No control without working support.',
    };
  }
  if (
    /\bpreview\b/.test(text) &&
    /\b(?:save|store|keep|download)\b/.test(text) &&
    /\b(?:account|log in|sign in)\b/.test(text)
  )
    return instruction(
      'the preview before the account step',
      'show the actual preview at readable scale before the save action.',
      'Keep the preview public where stated. Gate only the protected step. Do not equate an account with registration.',
    );
  if (/\b(?:email|e-mail|text|mail) (?:the |a |an |us |your )/.test(text))
    return instruction(
      'the stated sending instructions',
      'pair the requested material with its stated delivery channel.',
      'For email show the requested attachment and verified address together. Never substitute an upload or guarantee an estimate.',
    );
  const local = /\b(?:in person|on board|on site|at the (?:door|venue|counter)|drop[ -]?off)\b/.test(text);
  if (local && /\b(?:donat\w*|deliver|bring|drop[ -]?off|hand in)\b/.test(text))
    return instruction(
      'the stated in-person handoff',
      'pair the accepted items with the drop-off place and any stated exclusions.',
      'Keep the in-person handoff. No online payment, pickup or collection promise.',
    );
  if (local && /\b(?:depart\w*|arrival\w*|showtimes?|screenings?|timetable|schedule)\b/.test(text))
    return instruction(
      'the published timetable and on-site conditions',
      'align each departure or event with the relevant published time and location.',
      'Keep the stated purchase or admission step on site. No online ticketing or booking.',
    );
  if (/\b(?:opening hours|hours of operation|business hours|opening times)\b/.test(text))
    return instruction(
      'the published hours and location details',
      'keep each location name, address and opening hours in a single scannable row.',
      'Stack by location on narrow screens. No booking or invented hours.',
    );
  if (/\b(?:broadcast|stream|watch|view)\w*\b/.test(text) && /\b(?:replay\w*|recordings?|archive\w*)\b/.test(text))
    return instruction(
      'the broadcast and available recordings',
      'separate the live viewing area from a dated replay list.',
      'Verify the feed before showing live status. Only offer playback for authorized recordings.',
    );
  if (/\b(?:search|filter|look up|find)\s[^.]{0,90}\b(?:by|using|with)\s+\w/.test(text))
    return instruction(
      'the search and its matching results',
      'use the stated search key as the field label and align it with matching records.',
      'Keep the key with the result on mobile. Show an empty state and verify a real query before enabling search.',
    );
  if (/\b(?:cart|basket)\b/.test(text) && /\b(?:add|put|place)\b/.test(text))
    return instruction(
      'the item options and add-to-cart step',
      'show the item and pack size where given beside its stated variant choice.',
      'Carry the chosen option into the basket only when supported. Verify the basket contents.',
      'catalogue',
    );
  const operations =
    text.match(
      /\b(?:paste|type|enter|upload|count|mix|blend|combine|convert|translate|measure|calculate|compare|format|generate|preview)\b/g,
    ) || [];
  const output = operations.find((verb) =>
    /^(?:count|mix|blend|combine|translate|measure|format|generate|preview)$/.test(verb),
  );
  if (
    output &&
    !/\b(?:audio|sound|music|recording|video|track|podcast)\w*\b/.test(text) &&
    (operations.length > 1 || /\b(?:can|lets?|visitors?|users?|people|browser)\b/.test(text))
  ) {
    const detail =
      output === 'count'
        ? 'set the entered content beside its numeric count with the counted unit.'
        : /^(mix|blend|combine)$/.test(output)
          ? 'keep the original inputs visible beside the combined result, with labels independent of colour.'
          : 'pair the original input with its labelled output and highlight the change.';
    return instruction(
      'the ' + output + ' step and its result',
      detail,
      'Use the stated sequence (' +
        operations.slice(0, 4).join(' → ') +
        '). Verify the real result and access boundary before offering the action.',
    );
  }
  return null;
}

// A requested completion has precedence over a prerequisite such as
// checking dates. A prerequisite can be shown without promising completion.
function completion(text, section) {
  const overview = section ? 'In one supporting example, ' : 'In the first view, ';
  const collect = /\b(?:pickup|pick up|for collection|collect in|collect at)\b/.test(text);
  const browse = /\b(?:browse|inspect|explore|compare|choose|review)\b/.test(text);
  const records = /\b(?:record|log|save|bookmark)\s+(?:their |a |the |my )?[a-z]+/.test(text);
  const actions = [
    /\b(?:book|reserve) (?:a |an |the |their |your |our )\w|\b(?:can|to|and) (?:book|reserve)\b|\bmake a (?:reservation|booking)|booking appointments?\b\b/,
    /\b(?:apply for|submit (?:an? |their )?application|file (?:an? |their )?application)\b/,
    /\b(?:join|enrol in|enroll in|sign up for) (?:a |an |the |our |this )\w/,
    /\b(?:subscribe to|start a subscription|order (?:a )?recurring)\b/,
    /\b(?:request|arrange|ask (?:for|about)|inquire about|enquire about)\s+\w/,
    /\b(?:assign|delegate|allocate)\s+\w/,
  ].map((pattern) => pattern.test(text));
  const [book, apply, join, subscribe, request, assign] = actions;
  const sell = /\b(?:sell|sells|buy|order)\s+\w/.test(text);
  const save = records && /\b(?:identify|locate|find|browse|compare|choose|explore|search|shows?|view)\b/.test(text);
  if (actions.filter(Boolean).length + Number(save) + Number(sell && !subscribe) > 1) return false;
  function step(target, visual, guard, route = 'detail') {
    return {
      typeId: route === 'catalogue' ? 'ecommerce' : 'information',
      role: route === 'catalogue' ? 'shopper' : 'reader',
      direction:
        overview +
        visual +
        ' ' +
        guard +
        ' Keep the named actor, object and order of steps. If the destination is missing, explain the intended step using real details and omit its control.',
      target,
      route,
    };
  }
  if (book)
    return step(
      'availability and booking details',
      'pair the bookable option with its date or availability check. Keep the selection beside the booking step.',
      'Use only actual availability. Verify booking through confirmation before offering it. Do not substitute an enquiry.',
    );
  if (apply)
    return step(
      'application requirements and the stated submission process',
      'show who can apply and the requested outcome. Align stated requirements with the application step.',
      'Preserve the stated submission channel. Verify the application and receipt before linking. A contact form is not an application.',
    );
  if (join)
    return step(
      'participation details and the stated way to join',
      'pair the named activity with its next verified occurrence and how a newcomer joins.',
      'Use the actual participation path. Do not assume account creation or invent dates.',
    );
  if (subscribe || (collect && sell))
    return step(
      subscribe ? 'the recurring offer and subscription terms' : 'the item and pickup details',
      (subscribe
        ? 'pair the recurring offer with its stated frequency. Distinguish subscription from one-time purchase.'
        : 'place the item and its identifying detail alongside the choice.') +
        (collect ? ' Keep the pickup place and timing attached to that choice.' : ''),
      'Verify the supported options and resulting order before offering checkout.',
      'catalogue',
    );
  if (request && browse)
    return step(
      /\bconsultations?\b/.test(text)
        ? 'the consultation request about the selected work'
        : 'the enquiry about the selected work',
      'show a representative work at a useful scale. Carry its identity from browsing into the specific request.',
      'Use a contact channel only when it accepts that request. Verify receipt and never promise approval.',
      'enquiry',
    );
  if (assign)
    return step(
      'assignment instructions and the resulting work view',
      'show the named work moving to its assignee, then its place in the stated time view where supplied.',
      'Keep team data private. Use only a permitted example until access and assignment are verified.',
    );
  if (save)
    return step(
      /\b(?:record|log)\b/.test(text)
        ? 'identification and recording instructions'
        : 'the discovery step and instructions for saving the result',
      'show the object being identified or browsed and its distinguishing attribute before the saved record.',
      'Separate discovery from personal storage. Protect private entries and verify persistence before offering save.',
    );
  return null;
}

// Extract relationships, never customer strings. These cues refer to the
// subject and object in the adjacent facts, not to an inferred industry.
function statedWorkflow(text, surface) {
  const section = surface === 'section';
  function reading(target, composition, interaction) {
    return {
      typeId: 'information',
      role: 'reader',
      direction: [
        section ? 'Within the existing section grid,' : 'In the first view,',
        composition,
        interaction,
        'Use the object of the stated verb as the visual subject. Address the named audience directly. Omit unverified details.',
      ].join(' '),
      target,
    };
  }
  const input = /\b(?:enter|paste|type|supply|input|submit|provide|key in)\b/.test(text);
  const lookup = /\b(?:check|look up|retrieve|find|search|see|get|discover)\b/.test(text);
  const transform =
    /\b(?:remove|filter|clean|sort|extract|reformat|replace|deduplicate|merge|split|strip|summarize|summarise)\b/.test(
      text,
    );
  const publication =
    /\b(?:publish(?:es)?|post|posts|issue|issues|print|prints|circulate|circulates|release|releases)\s+\w/.test(text);
  const lending = /\b(?:lend|loan|borrow)(?:s|ing)?\b/.test(text);
  const timed = /\b(?:showtimes?|screenings?|timetables?|schedules?|times|dates|opening hours)\b/.test(text);
  const onsite = /\b(?:at the (?:door|venue|counter)|on site|in person|in store|offline)\b/.test(text);
  const schedule = timed && /\b(?:list|show|view|browse|check|find|publish|post|display)(?:s|es)?\b/.test(text);
  const browsing = /\b(?:browse|inspect|view|explore|consult)\b/.test(text);
  const transaction = /\b(?:sell|buy|order|shop|purchase)(?:s|ing)?\b/.test(text);
  if ((transaction && (lending || publication || schedule)) || (input && lookup && transform)) return false;
  if (input && (lookup || transform)) {
    const location = /\b(?:postal code|postcode|zip code|address|location|street)\b/.test(text);
    const dedupe = /\b(?:duplicate\w*|dedup\w*|repeated|unique)\b/.test(text);
    return reading(
      lookup ? 'the verified lookup or its instructions' : 'the stated transformation and its result',
      lookup
        ? 'pair the named input with its exact matching result. ' +
            (location
              ? 'Keep the address or postal code field above the local answer.'
              : 'Give the returned value the strongest weight.')
        : 'show the pasted or entered source beside the cleaned output. ' +
            (dedupe ? 'Highlight repeated entries and the single retained copy.' : 'Mark only the change requested.'),
      'Stack input before output on mobile. Exercise the real control, including empty input. Without it use a labelled example with public-safe data and no active form.',
    );
  }
  if (lending && !/\b(?:credit|mortgage|money|finance)\b/.test(text)) {
    return reading(
      'the loan list and stated collection instructions',
      'show the named loan items as a readable inventory with identifying details beside each item.',
      (onsite ? 'Keep in-person collection instructions with the list. ' : '') +
        'Let visitors browse the real list without implying sales, availability or reservations.',
    );
  }
  if (schedule && onsite) {
    return reading(
      'the published timetable and on-site conditions',
      'align each named event with its verified start times in a compact timetable.',
      'Keep the stated on-site step beside the times. Keep admission or collection at the stated place. No online ticketing, booking or checkout.',
    );
  }
  if (
    publication &&
    !schedule &&
    !transaction &&
    !/\b(?:software|platform|dashboard|tool|app|automatically|automation|autopilot)\b/.test(text)
  ) {
    const archive = /\b(?:previous|earlier|last|past|prior|archive)\b/.test(text);
    const periodic = /\b(?:daily|weekly|monthly|every|today|tonight|current)\b/.test(text);
    const paired = /\b(?:answers?|solutions?|results?|reveal)\b/.test(text);
    return reading(
      'the published material named in the brief',
      archive
        ? 'give the current edition its own reading area and put the previous edition below with a separate date label.'
        : periodic
          ? 'make the current edition the visual. Place the effective date above the entries. Group each item with its description and any stated price for scanning.'
          : 'lead with the published notices or entries as a quiet reading list. Pair each title with its related service details where given. Keep names and dates legible for the intended readers.',
      paired
        ? 'Preserve the activity’s original structure and any grid at narrow widths. Let readers reveal the corresponding answer separately without spoiling the current activity.'
        : 'Support reading the named material directly. Do not turn publication into an order, booking or subscription.',
    );
  }
  if (browsing && onsite && !transaction)
    return reading(
      'the published list and on-site instructions',
      'pair each list entry with its useful identifying detail.',
      'Browse here and complete the stated next step in person. Do not add checkout.',
    );
  return null;
}

module.exports = { accessStep, guestClause, explicitSteps, completion, statedWorkflow };
