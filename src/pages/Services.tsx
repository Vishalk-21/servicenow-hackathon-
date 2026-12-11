import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, MapPin, ShieldCheck } from 'lucide-react';
import { DepartmentIcon, Empty, PageTitle } from '../components';
import { concernLabels, departments } from '../data';
import type { Intent } from '../data';
import { useApp } from '../store';

export default function Services() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('');
  const [category, setCategory] = useState<string>('');
  const selected = params.get('service');
  const nav = useNavigate();

  const rows = departments.filter(
    (department) =>
      (!selected || selected === department.id) &&
      (!mode || department.modes.includes(mode)) &&
      (!category || department.intents.includes(category as Intent)) &&
      (department.name + ' ' + department.description + ' ' + department.services.join(' '))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );

  return (
    <main className="page">
      <div className="container">
        <PageTitle
          title="University services"
          subtitle="Choose a service directly without starting an AI chat—always available as a manual pathway."
        />

        <div className="chips" style={{ marginBottom: 14 }}>
          <input
            className="search"
            aria-label="Search services"
            placeholder="Search services or keywords"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select className="search" aria-label="Support mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="">All modes</option>
            <option>Online</option>
            <option>In person</option>
          </select>
          <select className="search" aria-label="Support category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {(Object.keys(concernLabels) as Intent[]).map((intent) => (
              <option key={intent} value={intent}>
                {concernLabels[intent]}
              </option>
            ))}
          </select>
          {selected && (
            <button className="btn secondary sm" onClick={() => setParams({})}>
              Show all services
            </button>
          )}
        </div>

        <p className="muted" style={{ marginBottom: 20, fontSize: 13 }}>
          Showing {rows.length} of {departments.length} fictional university services. All hours and wait times are simulated.
        </p>

        {rows.length === 0 && (
          <Empty
            title="No services found"
            body="Try another search term, clear the category filter, or switch support modes."
            action={
              <button
                className="btn secondary"
                onClick={() => {
                  setQuery('');
                  setMode('');
                  setCategory('');
                  setParams({});
                }}
              >
                Reset filters
              </button>
            }
          />
        )}

        <div className="grid">
          {rows.map((d) => (
            <article className="card card-interactive" key={d.id} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <DepartmentIcon id={d.id} />
                  <span className="tag">{d.short}</span>
                </div>
                <h3>{d.name}</h3>
                <p style={{ margin: '8px 0 12px' }}>{d.description}</p>
                <div className="chips" style={{ marginBottom: 12 }}>
                  {d.services.map((srv) => (
                    <span className="status-badge neutral" key={srv}>
                      {srv}
                    </span>
                  ))}
                </div>
                <div className="service-facts" style={{ marginBottom: 16 }}>
                  <span>
                    <MapPin size={14} /> {d.modes.join(' / ')}
                  </span>
                  <span>
                    <Clock3 size={14} /> Simulated wait: {d.wait}
                  </span>
                  <span>{d.hours}</span>
                </div>
              </div>

              {d.id === 'safety' ? (
                <Link className="btn primary" to="/resources">
                  <ShieldCheck size={16} /> View human support options
                </Link>
              ) : (
                <button
                  className="btn primary"
                  onClick={() => {
                    useApp.getState().setPlan(null);
                    useApp.getState().setSelected([d.id]);
                    nav('/review');
                  }}
                >
                  Request {d.short.toLowerCase()} support
                </button>
              )}
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
