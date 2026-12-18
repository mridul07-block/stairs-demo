import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buttonsMessage,
  flowMessage,
  listMessage,
  locationMessage,
  MessageShapeError,
  sendToWhatsApp,
  templateMessage,
  textMessage,
  type ListRow,
} from './transport';

const PHONE = { phone: '+919000000001' };
const USER_ID = 'IN.13491208655302741918';
const toPhone = { messaging_product: 'whatsapp', recipient_type: 'individual', to: '919000000001' };

describe('who a message goes to', () => {
  it('uses the phone number, digits only, when there is one', () => {
    expect(textMessage({ phone: '+91 90000-00001', waUserId: USER_ID }, 'Hello')).toEqual({
      ...toPhone,
      type: 'text',
      text: { preview_url: false, body: 'Hello' },
    });
  });

  it('uses the WhatsApp user ID when the number is hidden', () => {
    const message = textMessage({ waUserId: USER_ID }, 'Hello');
    expect(message).toEqual({
      messaging_product: 'whatsapp',
      recipient: USER_ID,
      type: 'text',
      text: { preview_url: false, body: 'Hello' },
    });
    expect(Object.keys(message)).not.toContain('to');
  });

  it('refuses a message to no one', () => {
    expect(() => textMessage({}, 'Hello')).toThrow(MessageShapeError);
    expect(() => textMessage({ phone: '', waUserId: ' ' }, 'Hello')).toThrow(/phone number/);
  });
});

describe('textMessage', () => {
  it('previews links only when asked', () => {
    expect(textMessage(PHONE, 'https://example.com', { previewUrl: true })).toMatchObject({
      text: { preview_url: true, body: 'https://example.com' },
    });
  });
});

describe('buttonsMessage', () => {
  const buttons = [
    { id: 'yes', title: 'Yes' },
    { id: 'no', title: 'No' },
    { id: 'later', title: 'x'.repeat(20) },
  ];

  it('builds reply buttons', () => {
    expect(buttonsMessage(PHONE, { body: 'Pick one', buttons })).toEqual({
      ...toPhone,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: 'Pick one' },
        action: {
          buttons: buttons.map((button) => ({ type: 'reply', reply: button })),
        },
      },
    });
  });

  it('adds a header and a footer when given', () => {
    const message = buttonsMessage(PHONE, {
      header: 'Above',
      body: 'Pick one',
      footer: 'Below',
      buttons: buttons.slice(0, 1),
    });
    expect(message.interactive).toMatchObject({
      header: { type: 'text', text: 'Above' },
      footer: { text: 'Below' },
    });
  });

  it('refuses more than three buttons, or none', () => {
    const four = [...buttons, { id: 'more', title: 'More' }];
    expect(() => buttonsMessage(PHONE, { body: 'Pick one', buttons: four })).toThrow(
      /4 reply buttons; WhatsApp allows 1 to 3/,
    );
    expect(() => buttonsMessage(PHONE, { body: 'Pick one', buttons: [] })).toThrow(
      MessageShapeError,
    );
  });

  it('refuses a title over 20 characters, or an empty one', () => {
    const long = [{ id: 'a', title: 'x'.repeat(21) }];
    expect(() => buttonsMessage(PHONE, { body: 'Pick one', buttons: long })).toThrow(
      /reply button title is 21 characters; WhatsApp allows 20/,
    );
    const empty = [{ id: 'a', title: ' ' }];
    expect(() => buttonsMessage(PHONE, { body: 'Pick one', buttons: empty })).toThrow(/is empty/);
  });

  it('counts an emoji as two characters, to stay on the safe side', () => {
    const fits = [{ id: 'a', title: `${'x'.repeat(18)}👍` }];
    expect(() => buttonsMessage(PHONE, { body: 'Pick one', buttons: fits })).not.toThrow();
    const over = [{ id: 'a', title: `${'x'.repeat(19)}👍` }];
    expect(() => buttonsMessage(PHONE, { body: 'Pick one', buttons: over })).toThrow(/allows 20/);
  });
});

describe('listMessage', () => {
  const rows = (count: number, from = 0): ListRow[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `row-${from + index}`,
      title: `Row ${from + index}`,
    }));

  it('builds a list in sections', () => {
    const message = listMessage(PHONE, {
      body: 'Pick a time',
      button: 'See times',
      sections: [
        { title: 'Morning', rows: [{ id: 'a', title: '10:30', description: 'Half an hour' }] },
        { rows: [{ id: 'b', title: '16:00' }] },
      ],
    });
    expect(message).toEqual({
      ...toPhone,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: 'Pick a time' },
        action: {
          button: 'See times',
          sections: [
            { title: 'Morning', rows: [{ id: 'a', title: '10:30', description: 'Half an hour' }] },
            { rows: [{ id: 'b', title: '16:00' }] },
          ],
        },
      },
    });
  });

  it('allows ten rows in all, and refuses eleven or none', () => {
    const list = (sections: { rows: ListRow[] }[]) =>
      listMessage(PHONE, { body: 'Pick', button: 'Open', sections });
    expect(() => list([{ rows: rows(6) }, { rows: rows(4, 6) }])).not.toThrow();
    expect(() => list([{ rows: rows(6) }, { rows: rows(5, 6) }])).toThrow(
      /11 rows; WhatsApp allows 1 to 10/,
    );
    expect(() => list([{ rows: [] }])).toThrow(MessageShapeError);
    expect(() => list([])).toThrow(MessageShapeError);
  });

  it('refuses a row title over 24 characters or a description over 72', () => {
    const list = (row: ListRow) =>
      listMessage(PHONE, { body: 'Pick', button: 'Open', sections: [{ rows: [row] }] });
    expect(() =>
      list({ id: 'a', title: 'x'.repeat(24), description: 'y'.repeat(72) }),
    ).not.toThrow();
    expect(() => list({ id: 'a', title: 'x'.repeat(25) })).toThrow(
      /row title is 25 characters; WhatsApp allows 24/,
    );
    expect(() => list({ id: 'a', title: 'Row', description: 'y'.repeat(73) })).toThrow(
      /row description is 73 characters; WhatsApp allows 72/,
    );
  });

  it('refuses a button label over 20 characters or a section title over 24', () => {
    const sections = [{ title: 'Section', rows: rows(1) }];
    expect(() => listMessage(PHONE, { body: 'Pick', button: 'x'.repeat(21), sections })).toThrow(
      /allows 20/,
    );
    expect(() =>
      listMessage(PHONE, {
        body: 'Pick',
        button: 'Open',
        sections: [{ title: 'x'.repeat(25), rows: rows(1) }],
      }),
    ).toThrow(/section title is 25 characters/);
  });
});

describe('flowMessage', () => {
  it('builds a form button by form ID, opening on a screen with data', () => {
    const message = flowMessage(PHONE, {
      body: 'Book here',
      cta: 'Open form',
      token: 'token-123',
      flowId: '400000000000004',
      action: 'navigate',
      screen: 'START',
      data: { branch: 'one' },
    });
    expect(message).toEqual({
      ...toPhone,
      type: 'interactive',
      interactive: {
        type: 'flow',
        body: { text: 'Book here' },
        action: {
          name: 'flow',
          parameters: {
            flow_message_version: '3',
            flow_token: 'token-123',
            flow_id: '400000000000004',
            flow_cta: 'Open form',
            flow_action: 'navigate',
            flow_action_payload: { screen: 'START', data: { branch: 'one' } },
          },
        },
      },
    });
  });

  it('builds one by form name, asking our endpoint for the first screen, as a draft', () => {
    const message = flowMessage(
      { waUserId: USER_ID },
      {
        body: 'Book here',
        cta: 'Open form',
        token: 'token-123',
        flowName: 'booking',
        action: 'data_exchange',
        draft: true,
      },
    );
    expect(message.recipient).toBe(USER_ID);
    expect(message.interactive).toMatchObject({
      action: {
        name: 'flow',
        parameters: {
          flow_message_version: '3',
          flow_token: 'token-123',
          flow_name: 'booking',
          flow_cta: 'Open form',
          flow_action: 'data_exchange',
          mode: 'draft',
        },
      },
    });
    const parameters = JSON.stringify(message);
    expect(parameters).not.toContain('flow_id');
    expect(parameters).not.toContain('flow_action_payload');
  });

  it('leaves out the mode when published, and empty opening data', () => {
    const message = flowMessage(PHONE, {
      body: 'Book here',
      cta: 'Open form',
      token: 'token-123',
      flowId: '400000000000004',
      action: 'navigate',
      screen: 'START',
      data: {},
    });
    const sent = JSON.stringify(message);
    expect(sent).not.toContain('mode');
    expect(sent).toContain('"flow_action_payload":{"screen":"START"}');
  });

  it('refuses a form message without the form, or data without a screen', () => {
    const common = { body: 'Book', cta: 'Open', token: 't', action: 'navigate' as const };
    expect(() => flowMessage(PHONE, { ...common, flowId: '' })).toThrow(MessageShapeError);
    expect(() => flowMessage(PHONE, { ...common, flowId: '4', data: { a: 1 } })).toThrow(
      /opening screen/,
    );
  });
});

describe('templateMessage', () => {
  it('builds a template with body values and button values', () => {
    const message = templateMessage(PHONE, {
      name: 'sample_reminder',
      language: 'en',
      body: ['Monday', '10:30'],
      buttons: [
        { index: 0, type: 'quick_reply', payload: 'confirm:1' },
        { index: 1, type: 'url', suffix: 'abc123' },
        { index: 2, type: 'flow', token: 'token-123' },
      ],
    });
    expect(message).toEqual({
      ...toPhone,
      type: 'template',
      template: {
        name: 'sample_reminder',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Monday' },
              { type: 'text', text: '10:30' },
            ],
          },
          {
            type: 'button',
            sub_type: 'quick_reply',
            index: '0',
            parameters: [{ type: 'payload', payload: 'confirm:1' }],
          },
          {
            type: 'button',
            sub_type: 'url',
            index: '1',
            parameters: [{ type: 'text', text: 'abc123' }],
          },
          {
            type: 'button',
            sub_type: 'flow',
            index: '2',
            parameters: [{ type: 'action', action: { flow_token: 'token-123' } }],
          },
        ],
      },
    });
  });

  it('sends no components for a template without values', () => {
    expect(templateMessage(PHONE, { name: 'sample_hello', language: 'en', body: [] })).toEqual({
      ...toPhone,
      type: 'template',
      template: { name: 'sample_hello', language: { code: 'en' } },
    });
  });
});

describe('locationMessage', () => {
  it('builds a pin on a map', () => {
    const place = { latitude: 12.9716, longitude: 77.5946, name: 'A place', address: 'A road' };
    expect(locationMessage(PHONE, place)).toEqual({
      ...toPhone,
      type: 'location',
      location: place,
    });
  });
});

describe('sendToWhatsApp', () => {
  const TOKEN = 'secret-access-token';
  const message = textMessage(PHONE, 'Hello');
  const fetchMock = vi.fn<typeof fetch>();
  const answer = (status: number, body: unknown) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '200000000000002');
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', TOKEN);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('calls no one when WhatsApp is not set up', async () => {
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', '');
    expect(await sendToWhatsApp(message)).toEqual({ status: 'not_configured' });
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', TOKEN);
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '');
    expect(await sendToWhatsApp(message)).toEqual({ status: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts the message and returns the ID Meta gave it', async () => {
    fetchMock.mockResolvedValue(
      answer(200, {
        messaging_product: 'whatsapp',
        contacts: [{ input: '919000000001', wa_id: '919000000001' }],
        messages: [{ id: 'wamid.NEW' }],
      }),
    );
    expect(await sendToWhatsApp(message)).toEqual({ status: 'sent', waMessageId: 'wamid.NEW' });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://graph.facebook.com/v27.0/200000000000002/messages');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
    });
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual(message);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns Meta's message and code when it refuses", async () => {
    fetchMock.mockResolvedValue(
      answer(400, {
        error: {
          message: '(#131030) Recipient phone number not in allowed list',
          type: 'OAuthException',
          code: 131030,
          error_data: { messaging_product: 'whatsapp', details: 'Add the number to the list.' },
          fbtrace_id: 'abc',
        },
      }),
    );
    expect(await sendToWhatsApp(message)).toEqual({
      status: 'failed',
      error: '(#131030) Recipient phone number not in allowed list: Add the number to the list.',
      code: 131030,
    });
  });

  it('reports a refusal that says nothing, and an answer without an ID', async () => {
    fetchMock.mockResolvedValue(answer(502, '<html>Bad gateway</html>'));
    expect(await sendToWhatsApp(message)).toEqual({
      status: 'failed',
      error: 'WhatsApp refused the message (HTTP 502).',
    });
    fetchMock.mockResolvedValue(answer(200, { messages: [] }));
    expect(await sendToWhatsApp(message)).toMatchObject({ status: 'failed' });
  });

  it('reports a network fault or a timeout without throwing, and never repeats the token', async () => {
    fetchMock.mockRejectedValue(new TypeError(`fetch failed for Bearer ${TOKEN}`));
    const offline = await sendToWhatsApp(message);
    expect(offline).toEqual({ status: 'failed', error: 'WhatsApp could not be reached.' });
    expect(JSON.stringify(offline)).not.toContain(TOKEN);

    fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));
    expect(await sendToWhatsApp(message)).toEqual({
      status: 'failed',
      error: 'WhatsApp did not answer in time.',
    });
  });
});
