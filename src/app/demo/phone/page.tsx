import type { Metadata } from 'next';
import { SendNow } from '@/app/(staff)/whatsapp/_parts/people';
import { Phone } from '@/app/(staff)/whatsapp/_parts/phone';
import { appDb } from '@/db';
import { one, type SearchParams } from '@/lib/params';
import { AccessDeniedError, requireAction } from '@/modules/access';
import { isPhoneId, phoneChat } from '@/modules/messaging';

export const metadata: Metadata = { title: 'Demo phone' };

/** Read fresh every time: the chat changes with every message. */
export const dynamic = 'force-dynamic';

/**
 * Only the test phone, for the demo showcase's phone frame. Links open inside it, as on a real
 * phone, and the timed messages can be sent from the buttons under it.
 */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('leads.work');
  const params = await searchParams;
  const asked = one(params.as);
  const chat =
    asked && isPhoneId(asked)
      ? await phoneChat(appDb(), user, asked).catch((error: unknown) => {
          if (error instanceof AccessDeniedError) return null;
          throw error;
        })
      : null;
  if (!chat) {
    return (
      <main className="demo-phone demo-phone-idle">
        <p>The client’s WhatsApp appears here.</p>
      </main>
    );
  }
  return (
    <main className="demo-phone">
      <Phone
        key={chat.as}
        chat={chat}
        firstWords={chat.chatId ? '' : (one(params.say) ?? '')}
        linksHere
      />
      {one(params.sends) === '1' ? (
        <div className="demo-sends">
          <SendNow
            as={chat.as}
            isOwner={chat.isOwner}
            isClient={chat.clientId !== null}
            mayRunSchedule={false}
          />
        </div>
      ) : null}
    </main>
  );
}
