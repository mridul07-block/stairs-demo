'use client';

import { useState } from 'react';
import { replyChatAction } from '@/modules/messaging/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

/** Write to this person on WhatsApp. Sending takes the chat over from the assistant. */
export function ReplyBox({ chatId, taken }: { chatId: string; taken: boolean }) {
  const [text, setText] = useState('');
  const { run, pending, problem } = useAct();
  return (
    <form
      className="reply-box"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim().length === 0) return;
        run(
          () => replyChatAction(chatId, text),
          () => {
            setText('');
          },
        );
      }}
    >
      <label className="label" htmlFor="reply-text">
        Reply on WhatsApp
      </label>
      <textarea
        id="reply-text"
        rows={3}
        maxLength={1000}
        value={text}
        aria-describedby="reply-note"
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <p className="note" id="reply-note">
        {taken
          ? 'The assistant is quiet in this chat until it is handed back.'
          : 'Sending a reply takes this chat over. The assistant then stays quiet until you hand it back.'}
      </p>
      <Problem text={problem} />
      <button className="btn" disabled={pending || text.trim().length === 0}>
        <Icon name="send" />
        Send
      </button>
    </form>
  );
}
