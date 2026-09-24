import { NavLink } from 'react-router-dom'

const TABS = [
  { to: '/admin', label: '概览', end: true },
  { to: '/admin/users', label: '用户管理' },
  { to: '/admin/models', label: '模型与 API' },
  { to: '/admin/invite-codes', label: '邀请码' },
  { to: '/admin/payments', label: '支付记录' },
]

export default function AdminNav() {
  return (
    <div className="mb-6 flex gap-2 border-b border-slate-800 pb-3">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            `rounded-lg px-4 py-2 text-sm font-medium transition ${
              isActive
                ? 'bg-black/20 text-white ring-1 ring-black/20'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </div>
  )
}
