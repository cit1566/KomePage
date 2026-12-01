import styles from './LoadingSkeleton.module.css';

type Shape = 'cards' | 'detail' | 'calendar' | 'rows' | 'editor' | 'intro';

export function LoadingSkeleton({ shape, label, className = '' }: { shape: Shape; label: string; className?: string }) {
  const lines = <><i className={styles.short} /><i className={styles.title} /><i /><i className={styles.medium} /></>;
  const count = shape === 'cards' || shape === 'rows' ? 3 : 1;
  return <div className={`${styles.root} ${className}`} data-loading-shape={shape}>
    <span role="status" className={styles.sr}>{label}</span>
    <div className={styles[shape]} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <div key={index} className={styles.block}>
        {shape === 'calendar' ? <>{lines}<div className={styles.grid}>{Array.from({ length: 42 }, (_, day) => <b key={day} />)}</div></>
          : shape === 'cards' ? <><b className={styles.cover} />{lines}</>
          : shape === 'detail' || shape === 'intro' ? <>{lines}<b className={styles.cover} /><i /><i className={styles.medium} /></>
          : lines}
      </div>)}
    </div>
  </div>;
}

export default function RouteLoading({ pathname }: { pathname: string }) {
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  const shape = path === '/calendar' ? 'calendar' : path === '/diary' ? 'cards'
    : path.endsWith('/edit') || path === '/diary/write_diary' ? 'editor'
    : path.startsWith('/diary/') ? 'detail' : path === '/about' ? 'intro' : 'rows';
  return <main className={styles.route}><LoadingSkeleton shape={shape} label="화면을 불러오는 중이에요." /></main>;
}
