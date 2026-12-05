import { useEffect, useState } from 'react';
import { MonitorPlay, Users, Car, Clock3 } from 'lucide-react';
import api from '../services/api';
import Card from './ui/Card';

export default function LiveBoardStatus() {
  const [latest, setLatest] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [connectionState, setConnectionState] = useState('connecting');

  useEffect(() => {
    api
      .get('/reservations')
      .then((res) => setReservations(res.data))
      .catch(() => setReservations([]));
  }, []);

  useEffect(() => {
    const events = new EventSource('/api/counts/stream');

    events.onopen = () => setConnectionState('live');
    events.onmessage = (event) => {
      setLatest(JSON.parse(event.data));
      setConnectionState('live');
    };
    events.onerror = () => setConnectionState('reconnecting');

    return () => events.close();
  }, []);

  const now = Date.now();
  const activeReservation = latest?.reservation_id
    ? reservations.find((row) => row._id === latest.reservation_id)
    : reservations.find((row) =>
        row.status === 'approved'
        && row.timeslot?.startTime
        && row.timeslot?.endTime
        && new Date(row.timeslot.startTime).getTime() <= now
        && new Date(row.timeslot.endTime).getTime() >= now
      );

  const adUrl = latest?.adCreativeUrl || activeReservation?.adCreativeUrl;
  const adName = latest?.advertiser
    || activeReservation?.advertiser?.companyName
    || activeReservation?.advertiser?.name
    || 'No advertiser';
  const boardName = latest?.board?.name
    || activeReservation?.board?.name
    || 'No board selected';

  return (
    <Card title="Live board activity">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_2fr]">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl p-4" style={{ background: '#EFF6FF' }}>
            <Users size={18} style={{ color: '#2563EB' }} />
            <p className="mt-2 text-[11px] font-semibold" style={{ color: '#8B93A7' }}>PEOPLE</p>
            <p className="mt-1 text-2xl font-bold" style={{ color: '#161B23' }}>
              {latest?.counts?.people ?? 0}
            </p>
          </div>
          <div className="rounded-xl p-4" style={{ background: '#ECFEFF' }}>
            <Car size={18} style={{ color: '#0891B2' }} />
            <p className="mt-2 text-[11px] font-semibold" style={{ color: '#8B93A7' }}>VEHICLES</p>
            <p className="mt-1 text-2xl font-bold" style={{ color: '#161B23' }}>
              {latest?.counts?.vehicles ?? 0}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl p-4" style={{ border: '1px solid #E7EAF3' }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1 text-[12px] font-semibold" style={{ color: '#2563EB' }}>
                <MonitorPlay size={14} /> {boardName}
              </p>
              <p className="mt-1 text-[13px] font-semibold" style={{ color: '#161B23' }}>
                {adUrl ? adName : 'No active ad'}
              </p>
            </div>
            <span
              className="rounded-md px-2 py-1 text-[10px] font-semibold"
              style={{
                background: connectionState === 'live' ? '#DCFCE7' : '#FEF3C7',
                color: connectionState === 'live' ? '#16A34A' : '#D97706',
              }}
            >
              {connectionState === 'live' ? 'LIVE' : connectionState.toUpperCase()}
            </span>
          </div>

          {adUrl ? (
            <a
              href={adUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex items-center gap-1 text-[12px] font-medium"
              style={{ color: '#2563EB' }}
            >
              <Clock3 size={12} /> View ad creative
            </a>
          ) : (
            <p className="mt-3 text-[12px]" style={{ color: '#8B93A7' }}>
              Waiting for an approved slot to play.
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
