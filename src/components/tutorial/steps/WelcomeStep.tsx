/** First screen: the VV18 logo, then the host's welcome text. */
export function WelcomeStep({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 py-8 text-center">
      <p className="vv-logo text-7xl motion-safe:animate-[vv-fade-in_700ms_ease-out]">VV18</p>
      <h1 className="font-display text-2xl font-bold text-vv-text">{title}</h1>
      <p className="whitespace-pre-line text-[15px] leading-relaxed text-vv-text2">{body}</p>
    </div>
  );
}
