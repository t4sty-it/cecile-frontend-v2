import { Notice, onNotice } from '@/lib/modules/notices'
import { CloseIcon } from '@/components/icons'
import { useEffect, useState } from 'react'
import './Notices.scss'

// Messages that don't belong to a command just typed (see lib/modules/notices):
// they stay until dismissed or acted upon.
export default function Notices() {
  const [notices, setNotices] = useState<Notice[]>([])

  useEffect(() => onNotice(notice => setNotices(ns => [...ns, notice])), [])

  const dismiss = (id: number) => setNotices(ns => ns.filter(n => n.id != id))

  if (notices.length == 0) return null

  return (
    // stopped so clicking a notice doesn't start a rubber-band selection
    <div className="notices" onMouseDown={e => e.stopPropagation()}>
      {notices.map(notice =>
        <div key={notice.id} className="notices__item" role="status">
          <p>{notice.message}</p>
          {notice.action &&
            <button onClick={() => { notice.action!.run(); dismiss(notice.id) }}>
              {notice.action.label}
            </button>
          }
          <button className="icon-button" title="Dismiss" onClick={() => dismiss(notice.id)}><CloseIcon /></button>
        </div>
      )}
    </div>
  )
}
