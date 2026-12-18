import { describe, expect, it } from 'vitest';
import { readWebhook, type InboundEvent } from './inbound';

const PHONE = '919000000001';
const USER_ID = 'IN.13491208655302741918';
const SECONDS = '1798000000';
const AT = new Date(1798000000 * 1000);

/** A webhook body as Meta posts it, with one change. */
function body(value: Record<string, unknown>, field = 'messages') {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '100000000000001',
        changes: [
          {
            field,
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '918000000000',
                phone_number_id: '200000000000002',
              },
              ...value,
            },
          },
        ],
      },
    ],
  };
}

const contact = { profile: { name: 'Sample Person' }, wa_id: PHONE, user_id: USER_ID };

/** One message from the sample person, with the given type and content. */
function messageBody(id: string, type: string, content: Record<string, unknown> = {}) {
  return body({
    contacts: [contact],
    messages: [{ from: PHONE, from_user_id: USER_ID, id, timestamp: SECONDS, type, ...content }],
  });
}

const sender = { waUserId: USER_ID, phone: `+${PHONE}`, name: 'Sample Person' };

function only(events: InboundEvent[]): InboundEvent {
  expect(events).toHaveLength(1);
  const [event] = events;
  if (!event) throw new Error('No event.');
  return event;
}

describe('readWebhook: messages', () => {
  it('reads a text message, with who sent it and when', () => {
    const event = only(readWebhook(messageBody('wamid.TEXT', 'text', { text: { body: 'Hello' } })));
    expect(event).toEqual({
      kind: 'message',
      key: 'msg:wamid.TEXT',
      waMessageId: 'wamid.TEXT',
      from: sender,
      at: AT,
      content: { type: 'text', text: 'Hello' },
    });
    expect(Object.keys(event)).not.toContain('referral');
  });

  it('reads a reply button', () => {
    const event = only(
      readWebhook(
        messageBody('wamid.BUTTON', 'interactive', {
          context: { from: '918000000000', id: 'wamid.OURS' },
          interactive: {
            type: 'button_reply',
            button_reply: { id: 'book', title: 'Book a visit' },
          },
        }),
      ),
    );
    expect(event).toMatchObject({
      key: 'msg:wamid.BUTTON',
      content: { type: 'button', id: 'book', title: 'Book a visit' },
    });
  });

  it('reads a quick-reply button on a template as a button', () => {
    const withPayload = only(
      readWebhook(
        messageBody('wamid.QUICK', 'button', { button: { text: 'Yes', payload: 'confirm:1' } }),
      ),
    );
    expect(withPayload).toMatchObject({
      content: { type: 'button', id: 'confirm:1', title: 'Yes' },
    });
    const bare = only(
      readWebhook(messageBody('wamid.QUICK2', 'button', { button: { text: 'Yes' } })),
    );
    expect(bare).toMatchObject({ content: { type: 'button', id: 'Yes', title: 'Yes' } });
  });

  it('reads a list choice', () => {
    const event = only(
      readWebhook(
        messageBody('wamid.LIST', 'interactive', {
          interactive: {
            type: 'list_reply',
            list_reply: { id: 'branch:2', title: 'Second branch', description: 'Near the park' },
          },
        }),
      ),
    );
    expect(event).toMatchObject({
      content: { type: 'list', id: 'branch:2', title: 'Second branch' },
    });
  });

  it('reads a finished form, with its token and answers', () => {
    const answers = { flow_token: 'token-123', day: '2027-01-04', slot: '10:30' };
    const event = only(
      readWebhook(
        messageBody('wamid.FORM', 'interactive', {
          interactive: {
            type: 'nfm_reply',
            nfm_reply: { name: 'flow', body: 'Sent', response_json: JSON.stringify(answers) },
          },
        }),
      ),
    );
    expect(event).toMatchObject({ content: { type: 'form', token: 'token-123', data: answers } });
  });

  it('reads a form without a token, and treats unreadable answers as "other"', () => {
    const form = (json: string) =>
      only(
        readWebhook(
          messageBody('wamid.FORM2', 'interactive', {
            interactive: { type: 'nfm_reply', nfm_reply: { response_json: json } },
          }),
        ),
      );
    const noToken = form('{"day":"2027-01-04"}');
    expect(noToken).toMatchObject({ content: { type: 'form', data: { day: '2027-01-04' } } });
    expect(noToken.kind === 'message' && Object.keys(noToken.content)).toEqual(['type', 'data']);
    for (const json of ['{not json', '[1,2]', '"text"', 'null']) {
      expect(form(json)).toMatchObject({ content: { type: 'other', waType: 'interactive' } });
    }
  });

  it('reads a location, whether Meta gives numbers or text', () => {
    const asNumbers = only(
      readWebhook(
        messageBody('wamid.PLACE', 'location', {
          location: { latitude: 12.9716, longitude: 77.5946, name: 'A place', address: 'A road' },
        }),
      ),
    );
    expect(asNumbers).toMatchObject({
      content: { type: 'location', latitude: 12.9716, longitude: 77.5946 },
    });
    expect(asNumbers.kind === 'message' && Object.keys(asNumbers.content)).toEqual([
      'type',
      'latitude',
      'longitude',
    ]);
    const asText = only(
      readWebhook(
        messageBody('wamid.PLACE2', 'location', {
          location: { latitude: '12.9716', longitude: '-77.5946' },
        }),
      ),
    );
    expect(asText).toMatchObject({
      content: { type: 'location', latitude: 12.9716, longitude: -77.5946 },
    });
  });

  it('keeps a kind it does not read as "other"', () => {
    const image = only(
      readWebhook(
        messageBody('wamid.IMAGE', 'image', {
          image: { id: '300000000000003', mime_type: 'image/jpeg', sha256: 'abc' },
        }),
      ),
    );
    expect(image).toMatchObject({ content: { type: 'other', waType: 'image' } });
    const reaction = only(
      readWebhook(
        messageBody('wamid.REACT', 'reaction', {
          reaction: { message_id: 'wamid.OURS', emoji: '👍' },
        }),
      ),
    );
    expect(reaction).toMatchObject({ content: { type: 'other', waType: 'reaction' } });
  });

  it('keeps a message whose content is not as expected, as "other"', () => {
    const oddText = only(readWebhook(messageBody('wamid.ODD', 'text', { text: { body: 42 } })));
    expect(oddText).toMatchObject({
      key: 'msg:wamid.ODD',
      content: { type: 'other', waType: 'text' },
    });
    const oddPlace = only(
      readWebhook(messageBody('wamid.ODD2', 'location', { location: { latitude: 'north' } })),
    );
    expect(oddPlace).toMatchObject({ content: { type: 'other', waType: 'location' } });
  });

  it('reads the ad a chat was started from', () => {
    const event = only(
      readWebhook(
        messageBody('wamid.AD', 'text', {
          text: { body: 'Hi' },
          referral: {
            source_url: 'https://fb.me/example',
            source_id: '120200000000000004',
            source_type: 'ad',
            headline: 'Sample headline',
            body: 'Sample ad text',
            media_type: 'image',
            image_url: 'https://example.com/ad.jpg',
            ctwa_clid: 'ARAkLkA8rmlFeiCktEJQ',
          },
        }),
      ),
    );
    expect(event).toMatchObject({
      content: { type: 'text', text: 'Hi' },
      referral: {
        sourceId: '120200000000000004',
        sourceUrl: 'https://fb.me/example',
        headline: 'Sample headline',
        ctwaClid: 'ARAkLkA8rmlFeiCktEJQ',
      },
    });
    expect(event.kind === 'message' && Object.keys(event.referral ?? {})).toHaveLength(4);
  });

  it('reads a message that carries a user ID and no phone number', () => {
    const event = only(
      readWebhook(
        body({
          contacts: [{ profile: { name: 'Sample Person', username: 'sample' }, user_id: USER_ID }],
          messages: [
            {
              from_user_id: USER_ID,
              id: 'wamid.NOPHONE',
              timestamp: SECONDS,
              type: 'text',
              text: { body: 'Hello' },
            },
          ],
        }),
      ),
    );
    expect(event).toMatchObject({ from: { waUserId: USER_ID, name: 'Sample Person' } });
    expect(event.kind === 'message' && Object.keys(event.from)).toEqual(['waUserId', 'name']);
  });

  it('reads the older shape too: a phone number and no user ID', () => {
    const event = only(
      readWebhook(
        body({
          contacts: [{ profile: { name: 'Sample Person' }, wa_id: PHONE }],
          messages: [
            {
              from: PHONE,
              id: 'wamid.OLD',
              timestamp: SECONDS,
              type: 'text',
              text: { body: 'Hi' },
            },
          ],
        }),
      ),
    );
    expect(event).toMatchObject({ from: { phone: `+${PHONE}`, name: 'Sample Person' } });
    expect(event.kind === 'message' && Object.keys(event.from)).toEqual(['phone', 'name']);
  });

  it('takes the user ID or number from the contact when the message lacks it', () => {
    const event = only(
      readWebhook(
        body({
          contacts: [contact],
          messages: [{ from: PHONE, id: 'wamid.MIX', timestamp: SECONDS, type: 'sticker' }],
        }),
      ),
    );
    expect(event).toMatchObject({ from: sender });
  });

  it('never gives one person the name of another', () => {
    const events = readWebhook(
      body({
        contacts: [contact],
        messages: [
          {
            from: '919000000002',
            id: 'wamid.OTHER',
            timestamp: SECONDS,
            type: 'text',
            text: { body: 'Hi' },
          },
        ],
      }),
    );
    expect(only(events)).toMatchObject({ from: { phone: '+919000000002' } });
    const [event] = events;
    expect(event?.kind === 'message' && Object.keys(event.from)).toEqual(['phone']);
  });

  it('works without a contacts list', () => {
    const event = only(
      readWebhook(
        body({
          messages: [
            {
              from: PHONE,
              id: 'wamid.BARE',
              timestamp: Number(SECONDS),
              type: 'text',
              text: { body: 'Hi' },
            },
          ],
        }),
      ),
    );
    expect(event).toMatchObject({ from: { phone: `+${PHONE}` }, at: AT });
  });
});

describe('readWebhook: statuses', () => {
  const status = (fields: Record<string, unknown>) =>
    body({
      statuses: [
        {
          id: 'wamid.OURS',
          timestamp: SECONDS,
          recipient_id: PHONE,
          recipient_user_id: USER_ID,
          ...fields,
        },
      ],
    });

  it('reads a delivery status', () => {
    const event = only(
      readWebhook(
        status({
          status: 'delivered',
          conversation: { id: 'abc', origin: { type: 'service' } },
          pricing: { billable: false, pricing_model: 'PMP', category: 'service' },
        }),
      ),
    );
    expect(event).toEqual({
      kind: 'status',
      key: 'status:wamid.OURS:delivered',
      waMessageId: 'wamid.OURS',
      status: 'delivered',
      at: AT,
    });
    expect(Object.keys(event)).not.toContain('error');
  });

  it('gives each step of one message its own key', () => {
    const keys = ['sent', 'delivered', 'read'].map(
      (step) => only(readWebhook(status({ status: step }))).key,
    );
    expect(keys).toEqual([
      'status:wamid.OURS:sent',
      'status:wamid.OURS:delivered',
      'status:wamid.OURS:read',
    ]);
  });

  it('reads why a message failed', () => {
    const event = only(
      readWebhook(
        status({
          status: 'failed',
          errors: [
            {
              code: 131047,
              title: 'Re-engagement message',
              message: 'Re-engagement message',
              error_data: { details: 'More than 24 hours have passed.' },
              href: 'https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes/',
            },
          ],
        }),
      ),
    );
    expect(event).toMatchObject({
      status: 'failed',
      error: 'Re-engagement message: More than 24 hours have passed. (code 131047)',
    });
  });

  it('reads a failure with only a code, or with nothing', () => {
    expect(
      only(readWebhook(status({ status: 'failed', errors: [{ code: 131026 }] }))),
    ).toMatchObject({ error: 'code 131026' });
    const bare = only(readWebhook(status({ status: 'failed' })));
    expect(Object.keys(bare)).not.toContain('error');
  });

  it('leaves out a status it does not follow', () => {
    expect(readWebhook(status({ status: 'deleted' }))).toEqual([]);
  });
});

describe('readWebhook: anything else', () => {
  it('returns nothing for garbage, and never throws', () => {
    const garbage: unknown[] = [
      undefined,
      null,
      '',
      'text',
      42,
      [],
      {},
      { object: 'page', entry: [] },
      { object: 'whatsapp_business_account' },
      { object: 'whatsapp_business_account', entry: 'no' },
      { object: 'whatsapp_business_account', entry: [null, 7, {}, { changes: 'no' }] },
      {
        object: 'whatsapp_business_account',
        entry: [{ changes: [null, {}, { field: 'messages' }] }],
      },
      body({ messages: 'no', statuses: { id: 1 } }),
      body({ messages: [null, 'x', {}, { id: 'wamid.X' }] }),
    ];
    for (const input of garbage) expect(readWebhook(input)).toEqual([]);
  });

  it('leaves out other fields, such as template updates', () => {
    expect(
      readWebhook(
        body(
          { event: 'APPROVED', message_template_id: 1, message_template_name: 'sample' },
          'message_template_status_update',
        ),
      ),
    ).toEqual([]);
  });

  it('skips malformed items and keeps the good ones beside them', () => {
    const good = {
      from: PHONE,
      id: 'wamid.GOOD',
      timestamp: SECONDS,
      type: 'text',
      text: { body: 'Hi' },
    };
    const events = readWebhook({
      object: 'whatsapp_business_account',
      entry: [
        'not an entry',
        {
          changes: [
            { field: 'messages', value: 'not a value' },
            {
              field: 'messages',
              value: {
                contacts: ['not a contact'],
                messages: [
                  { ...good, id: '' },
                  { ...good, id: 'wamid.NOTIME', timestamp: 'yesterday' },
                  { ...good, id: 'wamid.NOONE', from: undefined },
                  { ...good, id: 'wamid.NOTANUMBER', from: 'someone' },
                  good,
                ],
                statuses: [
                  { id: 'wamid.OURS', status: 'read' },
                  { id: 'wamid.OURS', status: 'read', timestamp: SECONDS },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(events.map((event) => event.key)).toEqual(['msg:wamid.GOOD', 'status:wamid.OURS:read']);
  });

  it('reads every entry and change of one body, in order', () => {
    const first = messageBody('wamid.A', 'text', { text: { body: 'One' } });
    const second = messageBody('wamid.B', 'text', { text: { body: 'Two' } });
    const events = readWebhook({ ...first, entry: [...first.entry, ...second.entry] });
    expect(events.map((event) => event.key)).toEqual(['msg:wamid.A', 'msg:wamid.B']);
  });
});
