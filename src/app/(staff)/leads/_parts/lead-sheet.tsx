import Link from 'next/link';
import { appDb } from '@/db';
import { clock, istDay, relativeDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import type { CurrentUser } from '@/modules/access';
import {
  ago,
  canHandBack,
  canLose,
  canTakeOver,
  leadDetail,
  LOST_REASON_MAX,
  LOST_REASONS,
  minutesBetween,
  nextByHand,
  SOURCE_LABEL,
  span,
  STAGE_LABEL,
  type ChatMessage,
  type LeadChat,
  type LeadStage,
} from '@/modules/leads';
import {
  handBackAction,
  moveLeadAction,
  reopenLeadAction,
  takeOverAction,
} from '@/modules/leads/actions';
import { ActButton } from '@/ui/act';
import { Sheet } from '@/ui/sheet';
import { LostForm } from './lost-form';
import { WaText } from '@/ui/wa-text';
import { ReplyBox } from './reply-box';

/** The dot beside the stage. The word is always there too. */
const STAGE_DOT: Partial<Record<LeadStage, string>> = {
  new: 'c-new',
  bought: 'c-ok',
  lost: 'c-quiet',
};

const NOT_ASKED = 'Not answered yet';

/** Who is answering the chat now, in one sentence. */
function answering(chat: LeadChat, meId: string): string {
  if (chat.state === 'bot') return 'The assistant is answering this chat.';
  if (chat.state === 'closed') return 'This chat is closed. Nobody is answering it.';
  if (chat.assignedStaffId === meId)
    return 'You are answering this chat. The assistant stays quiet.';
  if (chat.assignedStaffName) {
    return `${chat.assignedStaffName} is answering this chat. The assistant stays quiet.`;
  }
  return 'They asked for a person, and nobody has taken the chat yet. The assistant stays quiet.';
}

function Message({
  message,
  personName,
  today,
}: {
  message: ChatMessage;
  personName: string;
  today: string;
}) {
  const who =
    message.from === 'person'
      ? personName
      : message.from === 'assistant'
        ? 'Assistant'
        : `${message.staffName ?? 'A staff member'}, staff`;
  return (
    <li className={message.from === 'person' ? 'lead-msg them' : 'lead-msg us'}>
      <span className="lead-msg-who">
        <strong>{who}</strong>
        <span>
          {relativeDay(istDay(message.at), today)}, {clock(message.at)}
        </span>
      </span>
      <p>
        <WaText text={message.body} />
      </p>
      {message.error ? <span className="lead-msg-error">Not sent: {message.error}</span> : null}
    </li>
  );
}

/**
 * The side panel for one lead: where they came from, what they told us, the stage and how to
 * move it, and the chat with who is answering it. Only the roles that work leads get this far:
 * `leadDetail` refuses everyone else.
 */
export async function LeadSheet({
  id,
  user,
  path,
  params,
  now,
}: {
  id: string;
  user: CurrentUser;
  path: string;
  params: SearchParams;
  now: Date;
}) {
  const closeHref = hrefWith(path, params, { lead: null, ask: null });
  const lead = /^[0-9a-f-]{36}$/i.test(id) ? await leadDetail(appDb(), user, id) : null;
  if (!lead) {
    return (
      <Sheet title="Lead" closeHref={closeHref}>
        <p className="note">This lead could not be found. It may belong to another branch.</p>
      </Sheet>
    );
  }
  const today = istDay(now);
  const next = nextByHand(lead.stage);
  const lost = lead.stage === 'lost';
  const asking = one(params.ask) === 'lost' && canLose(lead.stage);
  const stayHref = hrefWith(path, params, { ask: null });
  const chat = lead.chat;
  const meId = user.actor.id;

  return (
    <Sheet title={lead.name} closeHref={closeHref}>
      <div className="visit-sum lead-sum">
        <span className={['tag', STAGE_DOT[lead.stage]].filter(Boolean).join(' ')}>
          {STAGE_LABEL[lead.stage]}
        </span>
        {chat?.waitingSince ? (
          <span className="tag c-ending">
            Waiting for a reply, {span(minutesBetween(chat.waitingSince, now))}
          </span>
        ) : null}
      </div>
      <dl className="facts">
        <dt>Came from</dt>
        <dd>{SOURCE_LABEL[lead.source]}</dd>
        {lead.adName ? (
          <>
            <dt>Ad</dt>
            <dd>
              {lead.adName}
              {lead.simulated ? ' (played on the test phone, not a real click)' : ''}
            </dd>
          </>
        ) : null}
        <dt>First wrote</dt>
        <dd>
          {relativeDay(istDay(lead.firstMessageAt), today)}, {clock(lead.firstMessageAt)} (
          {ago(lead.firstMessageAt, now)})
        </dd>
        {lead.phone ? (
          <>
            <dt>Phone</dt>
            <dd>{lead.phone}</dd>
          </>
        ) : null}
        {lost ? (
          <>
            <dt>Lost because</dt>
            <dd>{lead.lostReason ? lead.lostReason : 'No reason was given'}</dd>
          </>
        ) : null}
      </dl>

      {asking ? (
        <LostForm
          leadId={lead.id}
          reasons={LOST_REASONS}
          max={LOST_REASON_MAX}
          doneHref={stayHref}
        />
      ) : next || lost || canLose(lead.stage) ? (
        <div className="actions">
          {next ? (
            <ActButton action={moveLeadAction.bind(null, lead.id, next)}>
              Move to {STAGE_LABEL[next]}
            </ActButton>
          ) : null}
          {lost ? (
            <ActButton action={reopenLeadAction.bind(null, lead.id)}>Reopen this lead</ActButton>
          ) : null}
          {canLose(lead.stage) ? (
            <Link
              className="btn quiet"
              href={hrefWith(path, params, { ask: 'lost' })}
              scroll={false}
              replace
            >
              Mark as lost
            </Link>
          ) : null}
        </div>
      ) : null}
      {lead.stage === 'came_in' ? (
        <p className="note">This moves to Bought by itself when a package is sold to them.</p>
      ) : null}
      {lead.clientId ? (
        <p className="note">
          <Link className="link" href={`/clients/${lead.clientId}`}>
            {lead.name} is a client now. Open their page
          </Link>
        </p>
      ) : null}

      <section className="lead-part">
        <h3>What they told us</h3>
        <dl className="facts">
          <dt>Wants</dt>
          <dd>{lead.wants ?? NOT_ASKED}</dd>
          <dt>Branch</dt>
          <dd>{lead.branchName ?? NOT_ASKED}</dd>
          <dt>How soon</dt>
          <dd>{lead.howSoon ?? NOT_ASKED}</dd>
          <dt>Been before</dt>
          <dd>
            {lead.beenBefore === null ? NOT_ASKED : lead.beenBefore ? 'Yes' : 'No, new to STAIRS'}
          </dd>
        </dl>
        {lead.summary ? <p className="note">In short: {lead.summary}</p> : null}
      </section>

      <section className="lead-part">
        <h3>WhatsApp chat</h3>
        {chat ? (
          <>
            <p className="note">{answering(chat, meId)}</p>
            <div className="actions">
              {canTakeOver(chat, meId) ? (
                <ActButton action={takeOverAction.bind(null, lead.id)}>Take over</ActButton>
              ) : null}
              {canHandBack(chat.state) ? (
                <ActButton className="btn quiet" action={handBackAction.bind(null, lead.id)}>
                  Hand back to the assistant
                </ActButton>
              ) : null}
            </div>
            {chat.earlier > 0 ? (
              <p className="note">{chat.earlier} earlier messages are not shown.</p>
            ) : null}
            {chat.messages.length === 0 ? (
              <p className="note">No messages yet.</p>
            ) : (
              <ol className="lead-chat" aria-label="Messages, oldest first">
                {chat.messages.map((message) => (
                  <Message
                    key={message.id}
                    message={message}
                    personName={lead.name}
                    today={today}
                  />
                ))}
              </ol>
            )}
          </>
        ) : (
          <p className="note">No messages yet. This person has no WhatsApp chat with us.</p>
        )}
        {chat ? <ReplyBox chatId={chat.id} taken={chat.state === 'staff'} /> : null}
      </section>
    </Sheet>
  );
}
