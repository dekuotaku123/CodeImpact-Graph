export default function AiBadge({ ai }) {
  return (
    <span
      title={ai.online ? 'The owner’s local model is accepting requests' : 'The owner’s local model is not accepting requests right now'}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--line)] text-[11px] text-gray-400"
    >
      <span className={`w-1.5 h-1.5 rounded-full ${ai.online ? 'bg-violet-400 animate-pulse' : 'bg-gray-600'}`} />
      {ai.online ? `AI online · ${ai.model}` : 'AI offline'}
    </span>
  );
}
