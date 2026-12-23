import { TEXT } from '../constants/text.js';

const SIDEBAR_ITEMS = [
  {
    key: 'translations',
    label: TEXT.navTranslations,
    shortLabel: 'T',
  },
  {
    key: 'history',
    label: 'History',
    shortLabel: 'H',
  },
];

export default function Sidebar({ collapsed = false, activeKey = 'translations', onChange = () => {} }) {
  return (
    <aside className={collapsed ? 'sidebar collapsed' : 'sidebar'}>
      {SIDEBAR_ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={item.key === activeKey ? 'sidebar-item active' : 'sidebar-item'}
          title={item.label}
          onClick={() => onChange(item.key)}
        >
          {collapsed ? item.shortLabel : item.label}
        </button>
      ))}
    </aside>
  );
}
