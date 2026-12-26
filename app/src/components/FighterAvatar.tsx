const portraits = import.meta.glob<string>('../assets/avatars/*.{webp,jpg}', {
  eager: true, import: 'default',
});

export function FighterAvatar({ id }: { id: string }) {
  const src = portraits[`../assets/avatars/${id}.webp`] ?? portraits[`../assets/avatars/${id}.jpg`];
  return (
    <span className="fighter-avatar" aria-hidden="true">
      {src && <img key={src} src={src} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}
