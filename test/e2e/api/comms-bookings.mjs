/**
 * api/comms-bookings.mjs — Bookings of Harbor Cafe: its page, two services, two people, the week, its clients and
 * its till. Shapes read from backend/routes/customer-apps/bookings-*.js and the website's bookingsWorld.mjs.
 */
import { refuse, file } from './index.mjs';
import { crud, nextId, one, page, PIXEL } from './comms.mjs';

const B = '/customer-apps/:id/bookings';
const TZ = 'Europe/Lisbon';
const HOUR = 3600000;
const today = () => new Date(new Date().toISOString().slice(0, 10)).getTime();
const at = (days, hours) => new Date(today() + days * 24 * HOUR + hours * HOUR).toISOString();
const dayOf = (n) => at(n, 0).slice(0, 10);

const CUP = { id: 's1', name: 'Coffee tasting', color: 'blue', duration_minutes: 60 };
const CLASS = { id: 's2', name: 'Latte art class', color: 'teal', duration_minutes: 90 };
const LENA = { id: 'p1', name: 'Lena', color: 'teal' };
const RUTE = { id: 'p2', name: 'Rute', color: 'orange' };
const appointment = (id, day, hour, service, staff, client, extra = {}) => ({
  id,
  reference: `HC-${id.toUpperCase()}`,
  starts_at: at(day, hour),
  ends_at: at(day, hour + service.duration_minutes / 60),
  status: 'confirmed',
  source: 'online',
  meeting_url: null,
  reminded_at: null,
  price_cents: 1800,
  notes: null,
  client_note: null,
  service,
  staff,
  client,
  client_name: client?.name || null,
  series_id: null,
  location_id: null,
  ...extra,
});
const MARTA = { id: 'c1', name: 'Marta Reis', phone: '+351 900 000 222', email: 'marta@tide-hotel.test' };
const TOM = { id: 'c2', name: 'Tom Hale', phone: null, email: 'tom@hale.test' };
const week = () =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, intervals: weekday ? [{ start_minute: 540, end_minute: 1080 }] : [] }));
const client = (c, extra) => ({
  tax_id: null,
  birth_date: null,
  notes: null,
  marketing_consent: true,
  blocked: false,
  appointments_count: 3,
  no_show_count: 0,
  last_visit_at: at(-9, 10),
  loyalty_stamps: 3,
  loyalty_available: false,
  ...c,
  ...extra,
});

export const seed = () => ({
  bkPage: {
    id: 'pg1',
    slug: 'harbor-cafe',
    title: 'Harbor Cafe',
    description: 'Tastings and classes by the water.',
    timezone: TZ,
    currency: 'EUR',
    locale: 'en',
    online: true,
    phone: '+351 210 000 000',
    address: 'Quay Street 4',
    logo_url: null,
    cover_url: null,
    footer_note: null,
    appearance: 'auto',
    slot_interval_minutes: 30,
    min_notice_minutes: 60,
    max_advance_days: 60,
    cancel_deadline_minutes: 120,
    allow_staff_choice: true,
    allow_any_staff: true,
    require_email: false,
    reminder_lead_minutes: 1440,
    reminder_second_lead_minutes: 0,
    payment_mode: 'none',
    deposit_percent: null,
    waitlist_enabled: true,
    birthday_message_enabled: false,
    loyalty_enabled: true,
    loyalty_visits: 8,
    loyalty_reward: 'a free coffee',
    staff_access: 'all',
    staff_edit_own: false,
    sms_channel_id: null,
    sms_confirmation: false,
    sms_reminder: false,
    whatsapp_channel_id: null,
  },
  bkServices: [
    {
      ...CUP,
      description: 'Three origins, one table.',
      category: 'Tastings',
      buffer_minutes: 0,
      price_cents: 1800,
      online: true,
      show_price: true,
      staff_ids: ['p1', 'p2'],
      resource_ids: [],
      online_meeting: false,
      active: true,
      image_url: null,
      sort_order: 0,
    },
    {
      ...CLASS,
      description: null,
      category: 'Classes',
      buffer_minutes: 15,
      price_cents: 3500,
      online: true,
      show_price: true,
      staff_ids: ['p1'],
      resource_ids: ['r1'],
      online_meeting: false,
      active: true,
      image_url: null,
      sort_order: 1,
    },
  ],
  bkResources: [{ id: 'r1', name: 'Upper floor', kind: 'room', active: true }],
  bkStaff: [
    {
      ...LENA,
      email: 'lena@harbor.test',
      phone: null,
      bookable: true,
      active: true,
      service_ids: ['s1', 's2'],
      user_id: null,
      location_id: null,
    },
    { ...RUTE, email: null, phone: null, bookable: true, active: true, service_ids: ['s1'], user_id: null, location_id: null },
  ],
  bkHours: { business: week(), staff: {} },
  bkSpecial: [{ day: dayOf(3), staff_id: null, closed: true, intervals: [], note: 'Holiday' }],
  bkBlocks: [{ id: 'b1', staff_id: 'p2', starts_at: at(1, 9), ends_at: at(1, 12), note: 'Dentist' }],
  bkAppointments: [
    appointment('a1', 0, 10, CUP, LENA, MARTA),
    appointment('a2', 0, 14, CLASS, LENA, TOM, { source: 'backoffice', price_cents: 3500 }),
    appointment('a3', 1, 15, CUP, RUTE, MARTA),
  ],
  bkWait: [
    {
      id: 'w1',
      day: dayOf(1),
      from_minute: 540,
      to_minute: 720,
      name: 'Ines',
      phone: '+351 900 000 444',
      email: null,
      note: null,
      status: 'waiting',
      service: CUP,
      staff: null,
    },
  ],
  bkClients: [
    client(MARTA, { notes: 'Likes the window table.' }),
    client(TOM, { marketing_consent: false, appointments_count: 1, loyalty_stamps: 1 }),
  ],
  bkFiles: [],
  bkProducts: [{ id: 'k1', name: 'Bag of beans, 250 g', price_cents: 1200, stock: 14, active: true, tax_rate: null }],
  bkSales: [
    {
      id: 'v1',
      sold_at: at(-1, 11),
      appointment_id: null,
      client: MARTA,
      client_name: 'Marta Reis',
      subtotal_cents: 3000,
      discount_cents: 0,
      total_cents: 3000,
      paid_cents: 1800,
      owed_cents: 1200,
      note: null,
      items: [
        { id: 'i1', kind: 'service', name: 'Coffee tasting', staff_name: 'Lena', quantity: 1, unit_cents: 1800, line_cents: 1800 },
        { id: 'i2', kind: 'product', name: 'Bag of beans, 250 g', staff_name: null, quantity: 1, unit_cents: 1200, line_cents: 1200 },
      ],
      payments: [{ id: 'y1', amount_cents: 1800, method: 'card', created_at: at(-1, 11) }],
    },
  ],
  bkRates: [
    { id: 'p1', name: 'Lena', active: true, commission_percent: 10, product_commission_percent: 5 },
    { id: 'p2', name: 'Rute', active: true, commission_percent: 0, product_commission_percent: 0 },
  ],
  bkPlaces: [],
  bkQuestions: [{ id: 'q1', label: 'Any allergy?', kind: 'text', options: [], required: false, active: true }],
  bkTexts: [
    {
      kind: 'confirmation',
      channel: 'email',
      placeholders: ['client', 'service', 'date', 'time'],
      default: { subject: 'You are booked', body: 'Hi {client}, see you on {date} at {time}.' },
      own: null,
    },
    {
      kind: 'reminder',
      channel: 'sms',
      placeholders: ['client', 'service', 'date', 'time'],
      default: { subject: null, body: 'See you {date} at {time}.' },
      own: null,
    },
  ],
  bkCampaigns: [
    {
      id: 'g1',
      name: 'Autumn tasting',
      body: 'New beans are in. Come and taste them.',
      audience: 'lapsed',
      audience_days: 90,
      audience_service_id: null,
      status: 'draft',
      scheduled_at: null,
      recipients_total: 0,
      sent_count: 0,
      failed_count: 0,
      skipped_count: 0,
      last_error: null,
    },
  ],
  bkCalendar: { business: { url: null }, staff: [{ id: 'p1', name: 'Lena', active: true, url: null }] },
});

const total = (rows, key) => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
const patchPage = ({ state, body }) => {
  if (body.timezone && !body.timezone.includes('/')) throw refuse(400, 'VALIDATION_ERROR', 'Choose a time zone like Europe/Lisbon');
  return { data: Object.assign(state.bkPage, body) };
};

export const routes = {
  [`GET ${B}`]: ({ state }) => ({
    data: {
      page: state.bkPage,
      public_url: `https://harbor-cafe.orkosi.app/book/${state.bkPage.slug}`,
      counts: {
        locations: state.bkPlaces.length,
        services: state.bkServices.length,
        staff: state.bkStaff.length,
        clients: state.bkClients.length,
        upcoming: state.bkAppointments.filter((a) => a.status === 'confirmed').length,
        today: state.bkAppointments.filter((a) => a.starts_at.startsWith(dayOf(0)) && a.status !== 'cancelled').length,
      },
      setup: { page: true, hours: true, services: state.bkServices.length > 0, staff: state.bkStaff.length > 0, ready: true },
      kind_note: null,
    },
  }),
  [`PUT ${B}/page`]: patchPage,
  [`GET ${B}/page/defaults`]: () => ({ data: { values: { title: 'Harbor Cafe', slug: 'harbor-cafe', timezone: TZ }, sources: {} } }),
  [`GET ${B}/page/slug-check`]: ({ query }) => ({
    data: { slug: query.slug, available: query.slug !== 'taken', reason: query.slug === 'taken' ? 'taken' : null },
  }),
  [`POST ${B}/page/image`]: ({ body }) => ({ data: { kind: body.kind, url: null, content_type: 'image/png', size_bytes: 120 } }),
  ...crud(`${B}/services`, 'bkServices', { what: 'This service' }),
  [`POST ${B}/services/:row/image`]: ({ state, params }) => ({ data: one(state.bkServices, params.row) }),
  ...crud(`${B}/resources`, 'bkResources'),
  ...crud(`${B}/staff`, 'bkStaff', { what: 'This person' }),
  [`GET ${B}/members`]: () => page([{ id: 77, name: 'Ana', email: 'ana@harbor.test', role: 'owner', staff: null }]),
  [`GET ${B}/hours`]: ({ state }) => ({ data: state.bkHours }),
  [`PUT ${B}/hours`]: ({ state, body }) => {
    if (body.staff_id === null) state.bkHours.business = body.days;
    else if (body.days.length) state.bkHours.staff[body.staff_id] = body.days;
    else delete state.bkHours.staff[body.staff_id];
    return { data: state.bkHours };
  },
  [`GET ${B}/special-hours`]: ({ state }) => page(state.bkSpecial),
  [`PUT ${B}/special-hours`]: ({ state, body }) => {
    state.bkSpecial.push({ closed: false, intervals: [], ...body });
    return { data: body };
  },
  [`DELETE ${B}/special-hours`]: ({ state, query }) => {
    state.bkSpecial = state.bkSpecial.filter((d) => d.day !== query.day);
    return { data: { deleted: true } };
  },
  ...crud(`${B}/blocks`, 'bkBlocks'),
  [`GET ${B}/appointments`]: ({ state, query }) =>
    page(
      state.bkAppointments.filter((a) => (!query.from || a.starts_at >= query.from) && (!query.to || a.starts_at < query.to)),
      {},
      query,
    ),
  [`GET ${B}/appointments/:row`]: ({ state, params }) => ({ data: one(state.bkAppointments, params.row, 'This appointment') }),
  [`POST ${B}/appointments`]: ({ state, body }) => {
    const service = one(state.bkServices, body.service_id);
    const staff = state.bkStaff.find((s) => s.id === body.staff_id) || state.bkStaff[0];
    const starts = new Date(body.starts_at).getTime();
    if (
      !body.force &&
      state.bkAppointments.some((a) => a.status === 'confirmed' && a.staff.id === staff.id && new Date(a.starts_at).getTime() === starts)
    )
      throw refuse(409, 'SLOT_TAKEN', 'This time is taken');
    const who = state.bkClients.find((c) => c.id === body.client_id) || { id: `c${nextId()}`, ...body.client };
    const made = {
      ...appointment(`a${nextId()}`, 0, 0, service, staff, who, { source: 'backoffice', price_cents: service.price_cents }),
      starts_at: body.starts_at,
      ends_at: new Date(starts + service.duration_minutes * 60000).toISOString(),
    };
    state.bkAppointments.push(made);
    return [201, { data: made }];
  },
  [`PATCH ${B}/appointments/:row`]: ({ state, params, body }) => ({ data: Object.assign(one(state.bkAppointments, params.row), body) }),
  [`POST ${B}/appointments/:row/cancel`]: ({ state, params }) => ({
    data: Object.assign(one(state.bkAppointments, params.row), { status: 'cancelled' }),
  }),
  [`POST ${B}/appointments/:row/remind`]: () => ({ data: { email: 'sent', whatsapp: 'skipped' } }),
  [`GET ${B}/appointments/:row/messages`]: () =>
    page([
      {
        id: 1,
        kind: 'confirmation',
        channel: 'email',
        recipient: 'marta@tide-hotel.test',
        status: 'sent',
        detail: null,
        created_at: at(-2, 9),
      },
    ]),
  [`GET ${B}/appointments/:row/payment`]: () => ({ data: null }),
  [`GET ${B}/appointments/:row/sale`]: ({ state, params }) => {
    const a = one(state.bkAppointments, params.row);
    return {
      data: {
        sale: null,
        draft: {
          client_id: a.client?.id || null,
          client_name: a.client_name,
          items: [
            {
              kind: 'service',
              service_id: a.service.id,
              name: a.service.name,
              staff_id: a.staff.id,
              quantity: 1,
              unit_cents: a.price_cents,
            },
          ],
        },
      },
    };
  },
  [`GET ${B}/availability`]: ({ query }) => ({
    data: {
      timezone: TZ,
      days: [
        {
          date: query.from || query.date || dayOf(1),
          slots: [9, 10, 11].map((h) => ({ time: `${String(h).padStart(2, '0')}:00`, starts_at: at(1, h) })),
        },
      ],
    },
  }),
  ...crud(`${B}/waitlist`, 'bkWait'),
  ...crud(`${B}/clients`, 'bkClients', {
    make: (b) => ({ ...client({}), appointments_count: 0, last_visit_at: null, ...b }),
    what: 'This client',
  }),
  [`GET ${B}/clients/export.csv`]: () => file('text/csv', 'clients.csv', 'name,email\nMarta Reis,marta@tide-hotel.test\n'),
  [`POST ${B}/clients/import`]: () => ({
    data: { created: 2, updated: 0, unchanged: 1, skipped: 1, total: 4, skipped_rows: [{ row: 4, reason: 'No name' }] },
  }),
  [`GET ${B}/clients/:row`]: ({ state, params }) => ({
    data: {
      ...one(state.bkClients, params.row, 'This client'),
      appointments: state.bkAppointments.filter((a) => a.client?.id === params.row),
    },
  }),
  [`GET ${B}/clients/:row/loyalty`]: ({ state, params }) => ({
    data: {
      enabled: true,
      visits_needed: 8,
      reward: 'a free coffee',
      stamps: one(state.bkClients, params.row).loyalty_stamps,
      available: false,
      history: [],
    },
  }),
  [`GET ${B}/clients/:row/files`]: ({ state }) => ({ data: { files: state.bkFiles, can_add: true, max_bytes: 10485760, max_files: 50 } }),
  [`POST ${B}/clients/:row/files`]: ({ state, body }) => {
    const made = {
      id: `f${nextId()}`,
      name: body.name,
      content_type: 'image/png',
      size_bytes: PIXEL.length,
      is_image: true,
      note: null,
      uploaded_by_name: 'Ana',
      created_at: at(0, 0),
      can_delete: true,
    };
    state.bkFiles.push(made);
    return [201, { data: made }];
  },
  [`GET ${B}/clients/:row/files/:file`]: () => file('image/png', 'card.png', PIXEL),
  ...crud(`${B}/products`, 'bkProducts'),
  [`GET ${B}/sales`]: ({ state, query }) => {
    const rows = state.bkSales.filter((s) => !query.unpaid || s.owed_cents > 0);
    return page(
      rows,
      { totals: { sold_cents: total(rows, 'total_cents'), paid_cents: total(rows, 'paid_cents'), owed_cents: total(rows, 'owed_cents') } },
      query,
    );
  },
  [`POST ${B}/sales`]: ({ state, body }) => {
    const items = body.items.map((i, n) => ({
      id: `n${n}`,
      staff_name: null,
      quantity: 1,
      name: 'An item',
      ...i,
      line_cents: (i.quantity || 1) * (i.unit_cents || 0),
    }));
    const sum = total(items, 'line_cents') - (body.discount_cents || 0);
    const paid = total(body.payments || [], 'amount_cents');
    const made = {
      id: `v${nextId()}`,
      sold_at: new Date().toISOString(),
      client: null,
      client_name: null,
      note: null,
      ...body,
      items,
      subtotal_cents: total(items, 'line_cents'),
      discount_cents: body.discount_cents || 0,
      total_cents: sum,
      paid_cents: paid,
      owed_cents: sum - paid,
      payments: body.payments || [],
    };
    state.bkSales.unshift(made);
    return [201, { data: made }];
  },
  [`POST ${B}/sales/:row/payments`]: ({ state, params, body }) => {
    const s = one(state.bkSales, params.row);
    if (body.amount_cents > s.owed_cents) throw refuse(400, 'TOO_MUCH', 'This is more than what is owed');
    s.payments.push({ id: `y${nextId()}`, ...body });
    s.paid_cents += body.amount_cents;
    s.owed_cents -= body.amount_cents;
    return [201, { data: s }];
  },
  [`DELETE ${B}/sales/:row`]: ({ state, params }) => {
    state.bkSales = state.bkSales.filter((s) => s.id !== params.row);
    return { data: { deleted: true } };
  },
  [`GET ${B}/sales/debts`]: ({ state }) => {
    const owed = state.bkSales.filter((s) => s.owed_cents > 0);
    return {
      data: {
        clients: owed.map((s) => ({ client: s.client, name: s.client_name, owed_cents: s.owed_cents, since: s.sold_at, sales: 1 })),
        owed_cents: total(owed, 'owed_cents'),
        sales: owed.length,
      },
    };
  },
  [`GET ${B}/sales/commissions`]: ({ query }) => ({
    data: {
      from: query.from,
      to: query.to,
      staff: [
        {
          staff_id: 'p1',
          name: 'Lena',
          lines: 1,
          services_cents: 1800,
          products_cents: 0,
          commission_cents: 180,
          commission_percent: 10,
          product_commission_percent: 5,
        },
      ],
      totals: { services_cents: 1800, products_cents: 0, commission_cents: 180 },
    },
  }),
  [`GET ${B}/sales/commission-rates`]: ({ state }) => page(state.bkRates),
  [`PUT ${B}/sales/commission-rates`]: ({ state, body }) => {
    for (const r of body.staff) Object.assign(one(state.bkRates, r.id), r);
    return page(state.bkRates);
  },
  [`GET ${B}/stats`]: () => ({
    data: {
      total: 12,
      by_status: { confirmed: 2, completed: 8, no_show: 1, cancelled: 1 },
      by_source: { backoffice: 9, online: 3 },
      revenue_cents: 18400,
      new_clients: 4,
      by_service: [
        { service_id: 's1', name: 'Coffee tasting', count: 9, revenue_cents: 13000 },
        { service_id: 's2', name: 'Latte art class', count: 3, revenue_cents: 5400 },
      ],
      by_staff: [{ staff_id: 'p1', name: 'Lena', count: 12, revenue_cents: 18400 }],
      by_day: [0, 1, 2, 3, 4, 5, 6].map((n) => ({ date: dayOf(n - 6), count: [1, 0, 3, 2, 2, 3, 1][n] })),
    },
  }),
  ...crud(`${B}/locations`, 'bkPlaces'),
  ...crud(`${B}/form-fields`, 'bkQuestions'),
  [`GET ${B}/payments/state`]: ({ state }) => ({
    data: {
      ready: false,
      reason_text: 'Connect Stripe under Payments to be paid when people book.',
      payment_mode: state.bkPage.payment_mode,
    },
  }),
  [`GET ${B}/messages/channels`]: () => ({
    data: {
      channels: [
        { id: 62, kind: 'sms', display_name: 'Counter', number: '+351210000000', status: 'active', can_send: true, blocked: null },
      ],
    },
  }),
  [`GET ${B}/messages/templates`]: ({ state }) => page(state.bkTexts),
  [`PUT ${B}/messages/templates/:kind/:channel`]: ({ state, params, body }) => {
    const unknown = /\{(\w+)\}/g;
    const t = state.bkTexts.find((x) => x.kind === params.kind && x.channel === params.channel);
    for (const m of body.body.matchAll(unknown))
      if (!t.placeholders.includes(m[1])) throw refuse(400, 'UNKNOWN_PLACEHOLDER', `{${m[1]}} is not something this message can say`);
    t.own = body;
    return { data: t };
  },
  [`DELETE ${B}/messages/templates/:kind/:channel`]: ({ state, params }) => {
    const t = state.bkTexts.find((x) => x.kind === params.kind && x.channel === params.channel);
    t.own = null;
    return { data: t };
  },
  [`GET ${B}/messages/undelivered`]: () => ({
    data: {
      days: 14,
      total: 2,
      reasons: [{ channel: 'sms', detail: 'Not enough credits to send this message', count: 2, last_at: at(-1, 9) }],
    },
  }),
  ...crud(`${B}/campaigns`, 'bkCampaigns', { make: (b) => ({ status: 'draft', recipients_total: 0, sent_count: 0, ...b }) }),
  [`POST ${B}/campaigns/audience`]: () => ({ data: { recipients: 23, segments: 1, room: null } }),
  [`POST ${B}/campaigns/:row/send`]: ({ state, params, body }) => ({
    data: Object.assign(one(state.bkCampaigns, params.row), {
      status: 'queued',
      scheduled_at: body.scheduled_at || null,
      recipients_total: 23,
    }),
  }),
  [`POST ${B}/campaigns/:row/cancel`]: ({ state, params }) => ({
    data: Object.assign(one(state.bkCampaigns, params.row), { status: 'cancelled' }),
  }),
  [`GET ${B}/calendar`]: ({ state }) => ({ data: state.bkCalendar }),
  [`POST ${B}/calendar/link`]: ({ state, body }) => {
    const url = 'https://harbor-cafe.orkosi.app/api/public/bookings/calendar/example.ics';
    const at0 = body.staff_id ? one(state.bkCalendar.staff, body.staff_id) : state.bkCalendar.business;
    at0.url = url;
    return { data: { staff_id: body.staff_id, url } };
  },
  [`GET ${B}/google`]: () => ({ data: { included: true, configured: true, connections: [] } }),
};
