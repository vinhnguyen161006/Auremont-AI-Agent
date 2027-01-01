import { useState } from "react";
import { api } from "../../api/client";
import type { MessageResponse } from "../../types";
import { AlertIcon, CheckIcon, CopyIcon, LoaderIcon } from "../../components/Icons";
import { CitationList } from "../../components/CitationList";
import { MessageContent } from "../../components/MessageContent";
import { AnswerImageStrip } from "./AnswerImageStrip";
import { PropertyListingCarousel } from "../PropertyListingCarousel";

interface HitlCardProps {
  message: MessageResponse;
  onConfirmed: () => void;
}

// Commitment-risk warning card — confirmation is mandatory before send/copy.
export function HitlCard({ message, onConfirmed }: HitlCardProps) {
  const [confirming, setConfirming] = useState(false);
  // Seeded from the server: confirmation lives in the audit trail, so reopening a
  // conversation must show an already-approved answer as approved.
  const [confirmed, setConfirmed] = useState(message.hitl_confirmed);
  const [copied, setCopied] = useState(false);

  const confirm = async () => {
    setConfirming(true);
    try {
      await api.post(`/hitl/${message.id}/confirm`, { confirmed_content: message.content });
      // Only allow copying the content to send to the customer after the Sale
      // has read and confirmed it.
      try {
        await navigator.clipboard.writeText(message.content);
        setCopied(true);
      } catch {
        // Clipboard access blocked (non-HTTPS context / permission not granted) —
        // still treat the confirmation as successful.
      }
      setConfirmed(true);
      onConfirmed();
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="hitl-card">
      <div className="hitl-head">
        <AlertIcon size={16} />
        <span className="hitl-title">Cảnh báo thông tin cam kết</span>

        {/* Confirmation stays mandatory (spec §5.2d): copying only happens through this gate,
            never straight from the card body. */}
        <button
          onClick={confirm}
          disabled={confirming || confirmed}
          className={`btn btn-sm ${confirmed ? "btn-outline" : "btn-primary"}`}
          type="button"
        >
          {confirming ? (
            <LoaderIcon size={15} className="icon-spin" />
          ) : confirmed ? (
            <CheckIcon size={15} />
          ) : (
            <CopyIcon size={15} />
          )}
          {confirmed ? "Đã xác nhận" : "Xác nhận và sao chép"}
        </button>
      </div>

      <div className="hitl-body">
        <MessageContent content={message.content} fromAi />
      </div>

      {message.citations && message.citations.length > 0 && (
        <CitationList citations={message.citations} className="hitl-sources" label="Tài liệu" />
      )}

      {message.images && message.images.length > 0 && <AnswerImageStrip images={message.images} />}
      {message.listings && message.listings.length > 0 && (
        <PropertyListingCarousel listings={message.listings} />
      )}

      {copied && (
        <p className="hitl-confirmed" role="status">
          Đã sao chép câu trả lời, bạn có thể dán gửi khách.
        </p>
      )}
    </div>
  );
}
