import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSocket } from '../../services/socket.js';
import useTripStore from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';

export function ChatPanel() {
  const { tripId, chatMessages, addChatMessage } = useTripStore(
    useShallow((s) => ({
      tripId: s.trip?.id,
      chatMessages: s.chatMessages,
      addChatMessage: s.addChatMessage
    }))
  );
  const user = useAuthStore((s) => s.user);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(80);
  const endRef = useRef(null);
  const visibleMessages = chatMessages.length > visibleLimit
    ? chatMessages.slice(chatMessages.length - visibleLimit)
    : chatMessages;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const sendMessage = (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !tripId) return;
    const socket = getSocket();
    if (!socket.connected) {
      setSendError('Chat is reconnecting. Please try again.');
      return;
    }

    const clientTempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date().toISOString();
    addChatMessage({
      id: clientTempId,
      clientTempId,
      userId: user?.id,
      userName: user?.name || 'You',
      text,
      createdAt,
      pending: true
    });
    setSendError('');
    socket.timeout(5000).emit('chat:send', { tripId, text, clientTempId }, (timeoutError, result) => {
      if (!timeoutError && result?.ok) {
        if (result.message) addChatMessage(result.message);
        return;
      }

      const currentMessage = useTripStore.getState().chatMessages.find(
        (message) => message.clientTempId === clientTempId
      );
      if (currentMessage && !currentMessage.pending) return;

      addChatMessage({
        id: clientTempId,
        clientTempId,
        userId: user?.id,
        userName: user?.name || 'You',
        text,
        createdAt,
        pending: false,
        failed: true
      });
      setSendError(result?.error || 'Message could not be sent. Please try again.');
    });
    setDraft('');
  };

  return (
    <div className="flex flex-col max-h-full bg-white">
      <div className="px-4 py-2.5 border-b border-[#E8EAED] bg-[#F8F9FA] flex items-center gap-2 shrink-0">
        <MessageCircle className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
        <p className="text-xs font-medium text-[#5F6368]">Live trip chat</p>
      </div>
      <div className="flex-1 min-h-0 max-h-[340px] overflow-y-auto overscroll-contain p-3 space-y-2">
        {chatMessages.length === 0 && (
          <div className="py-6 flex flex-col items-center justify-center text-center text-[#9aa0a6] px-8">
            <MessageCircle className="w-8 h-8 mb-2 text-[#dadce0]" strokeWidth={1.75} />
            <p className="text-xs font-semibold">Start the conversation</p>
            <p className="text-[10px] mt-1">Coordinate your next stop with the group.</p>
          </div>
        )}
        {chatMessages.length > visibleLimit && (
          <div className="text-center pb-1">
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + 80)}
              className="px-3 py-1 rounded-full text-[11px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE] transition-colors"
            >
              Load earlier messages ({chatMessages.length - visibleLimit} older)
            </button>
          </div>
        )}
        {visibleMessages.map((message) => {
          const isMine = message.userId === user?.id;
          return (
            <div key={message.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[82%] rounded-2xl px-3 py-2 ${isMine ? 'bg-[#1a73e8] text-white rounded-br-sm' : 'bg-[#f1f3f4] text-[#202124] rounded-bl-sm'} ${message.pending || message.failed ? 'opacity-75' : ''}`}>
                {!isMine && <p className="text-[10px] font-bold text-[#1a73e8] mb-0.5">{message.userName}</p>}
                <p className="text-xs leading-5 break-words">{message.text}</p>
                <p className={`text-[9px] mt-1 tabular-nums ${isMine ? 'text-blue-100' : 'text-[#80868b]'}`}>
                  {message.pending ? 'Sending…' : message.failed ? 'Not sent' : new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form onSubmit={sendMessage} className="p-3 border-t border-[#f1f3f4] flex gap-2 shrink-0">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={500}
          placeholder="Write a message..."
          aria-label="Write a message"
          className="min-w-0 flex-1 rounded-full border border-[#dadce0] px-3 py-2 text-base md:text-xs text-[#202124] outline-none focus:border-[#1a73e8] focus:ring-1 focus:ring-[#1a73e8]"
        />
        <button type="submit" disabled={!draft.trim()} title="Send message" aria-label="Send message" className="w-9 h-9 shrink-0 rounded-full bg-[#1a73e8] text-white flex items-center justify-center disabled:bg-[#dadce0] disabled:text-[#80868b]">
          <Send className="w-4 h-4" />
        </button>
      </form>
      {sendError && <p role="alert" className="px-3 pb-2 text-xs text-[#D93025]">{sendError}</p>}
    </div>
  );
}

export default ChatPanel;
