const portraits = import.meta.glob<string>('../assets/avatars/*.webp', {
  eager: true, import: 'default',
});

export function FighterAvatar({ id }: { id: string }) {
  const src = portraits[`../assets/avatars/${id}.webp`];
  return (
    <span className="fighter-avatar" aria-hidden="true">
      {src && <img key={src} src={src} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}
