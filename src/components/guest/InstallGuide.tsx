/** iPhone/iPad outside the home screen: how to install the app to get notifications. */
export function InstallGuide({ onClose }: { onClose: () => void }) {
  return (
    <section className="rounded-xl border border-vv-violet/35 bg-vv-card2 p-3 text-sm text-vv-text">
      <p className="font-semibold">Per ricevere le notifiche su iPhone:</p>
      <ol className="my-2 list-decimal space-y-1 pl-5 text-vv-text2">
        <li>tocca Condividi (il quadrato con la freccia)</li>
        <li>scegli «Aggiungi alla schermata Home»</li>
        <li>apri VV18 dall&apos;icona e attiva le notifiche.</li>
      </ol>
      <p className="text-vv-text2">Dovrai rientrare con il PIN o con Face ID.</p>
      <button
        type="button"
        onClick={onClose}
        className="mt-3 min-h-11 rounded-xl border border-vv-violet/60 px-4 text-vv-text hover:border-vv-violet"
      >
        Ho capito
      </button>
    </section>
  );
}
