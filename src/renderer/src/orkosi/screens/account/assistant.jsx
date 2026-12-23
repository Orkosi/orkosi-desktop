/**
 * Settings › Assistant — Orkosi's own assistant: talking to it, how it talks to the person, and what it remembers.
 *
 *   (the conversations: _chat.jsx, _talk.jsx; its manner and its memory: _assistant-style.jsx)
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Page, Tabs } from '../../kit.jsx';
import { Chat } from './_chat.jsx';
import { Manner } from './_assistant-style.jsx';
import './account.css';

export default function Assistant() {
  const { params } = useOrkosi();
  const [tab, setTab] = useState(params.tab === 'style' ? 'style' : 'chat');
  return (
    <Page hint={tab === 'chat' ? 'Ask for work, a figure or an explanation. It knows your products and your tasks.' : undefined}>
      <Tabs
        label="Assistant"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'chat', label: 'Chat' },
          { id: 'style', label: 'How it talks and what it remembers' },
        ]}
      />
      {tab === 'chat' ? <Chat /> : <Manner />}
    </Page>
  );
}
