import { useCallback, useEffect, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import type { ChatSessionResponse } from "../../types";
import { ChatWindow } from "./ChatWindow";
import { SessionList } from "./SessionList";
import { ChatSuggestions } from "./ChatSuggestions";
import { ChatIcon } from "../../components/Icons";
import { AuremontAvatar } from "../../components/AuremontAvatar";
import { useAuth } from "../../hooks/useAuth";

// ChatGPT-style shell: Session sidebar on the left, main chat panel, and a
// context panel on the right.
export function SalePage() {
  const { username } = useAuth();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<ChatSessionResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [listOpen, setListOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setListOpen(false), [pathname]);

  const reload = useCallback(() => {
    api
      .get<ChatSessionResponse[]>("/sale/sessions")
      .then(setSessions)
      .catch(() => setSessions([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(reload, [reload]);

  // Before a session is selected: create a new session as soon as the user types
  // or picks a suggestion, matching the "type to start" flow of the MOSO design.
  const startSession = useCallback(
    async (prefill?: string) => {
      const session = await api.post<ChatSessionResponse>("/sale/sessions", {});
      setSessions((prev) => [session, ...prev]);
      navigate(`/chat/sessions/${session.id}`, prefill ? { state: { prefill } } : undefined);
    },
    [navigate],
  );

  return (
    <div className="chat-shell">
      {listOpen && (
        <button type="button" className="drawer-scrim" aria-label="Đóng danh sách đoạn chat" onClick={() => setListOpen(false)} />
      )}
      <SessionList sessions={sessions} loading={loading} onChange={setSessions} open={listOpen} />
      <Routes>
        <Route path="sessions/:sessionId" element={<ChatWindow onSessionsChange={reload} onOpenList={() => setListOpen(true)} />} />
        <Route
          path="*"
          element={
            <div className="chat-page">
              <button className="btn btn-outline btn-sm chat-list-open" type="button" onClick={() => setListOpen(true)}>
                <ChatIcon size={15} />
                Các đoạn chat
              </button>
              <div className="chat-messages">
                <div className="chat-messages-inner">
                  <div className="chat-landing">
                    <AuremontAvatar size={56} emotion="greeting" className="chat-landing-mascot" />
                    <h2 className="chat-empty-title">Hỏi Auremont bằng câu nói của bạn</h2>
                    <p className="chat-empty-text">
                      Chào {username ?? "bạn"}, mô tả điều cần tra cứu (bảng giá, mặt bằng, chính sách bán hàng).
                      Auremont sẽ tự mở cuộc trò chuyện mới và trả lời kèm trích nguồn.
                    </p>
                    <ChatSuggestions onPick={startSession} />
                  </div>
                </div>
              </div>
            </div>
          }
        />
      </Routes>
    </div>
  );
}
