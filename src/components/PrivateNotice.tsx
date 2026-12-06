export function PrivateNotice({ ownerOnly }: { ownerOnly?: boolean }) {
  return (
    <main className="join">
      <h1>מציאות לדירה</h1>
      {ownerOnly ? <p>רק מנהל הלוח רואה את המסך הזה.</p> : <p>האתר פרטי. אם קיבלתם קישור הזמנה, פתחו אותו מהטלפון שלכם.</p>}
    </main>
  );
}
