export function Settings({ user, onSave }: Props) {
  const [draft, setDraft] = useState(user.profile);
  return (
    <form onSubmit={() => onSave(draft)}>
      <fieldset className="space-y-2">
        <label htmlFor="name">Name</label>
        <input id="name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <label htmlFor="email">Email</label>
        <input id="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
      </fieldset>
      <button type="submit">Save</button>
    </form>
  );
}
