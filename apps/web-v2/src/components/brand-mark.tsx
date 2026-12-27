import Image from 'next/image';

export function BrandMark({ dark }: { dark?: boolean }) {
  // Load both variants in switchable workspaces so the reveal never waits on an image.
  return (
    <span aria-hidden="true">
      {(dark === undefined ? ['light'] : ['light', 'dark']).map((mode) => (
        <Image
          key={mode}
          src={`/fresi-${mode}.png`}
          alt=""
          width={44}
          height={44}
          loading="eager"
          style={{
            display: mode === (dark ? 'dark' : 'light') ? 'block' : 'none',
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            borderRadius: 'inherit',
          }}
        />
      ))}
    </span>
  );
}
