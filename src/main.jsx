import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const navigation = [
  { label: 'Today', icon: 'sun' },
  { label: 'Upcoming', icon: 'calendar' },
  { label: 'Inbox', icon: 'inbox', count: 4 },
];

const projectColors = ['#7c6cf2', '#f59e0b', '#2fb7a8', '#e76f51'];

function Icon({ name, size = 18 }) {
  const paths = {
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    inbox: <><path d="M4 4h16v14H4z" /><path d="M4 14h4l2 2h4l2-2h4" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    more: <><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" /></>,
  };

  return <svg aria-hidden="true" className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function Sidebar({ activeView, projects, onSelect, onCreate, onRename, onDelete }) {
  return (
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">P</span><span>Planner</span></div>
      <button className="new-task" type="button"><Icon name="plus" size={17} /> New task <span className="shortcut">⌘ N</span></button>
      <nav className="nav-list" aria-label="Main navigation">
        {navigation.map((item) => (
          <button className={`nav-item ${activeView === item.label ? 'active' : ''}`} key={item.label} type="button" onClick={() => onSelect(item.label)}>
            <Icon name={item.icon} /> <span>{item.label}</span>{item.count && <span className="count">{item.count}</span>}
          </button>
        ))}
      </nav>
      <div className="section-heading"><span>Projects</span><button type="button" aria-label="Add project" onClick={onCreate}><Icon name="plus" size={16} /></button></div>
      <div className="project-list">
        {projects.map((project) => (
          <div className={`project-row ${activeView === project.name ? 'active' : ''}`} key={project.id}>
            <button className="project-item" type="button" onClick={() => onSelect(project.name)}><span className="project-dot" style={{ background: project.color }} />{project.name}</button>
            <button className="project-menu" type="button" aria-label={`Manage ${project.name}`} onClick={() => {
              const action = window.prompt(`Manage ${project.name}: enter rename or delete`);
              if (action?.toLowerCase() === 'rename') onRename(project);
              if (action?.toLowerCase() === 'delete') onDelete(project);
            }}>•••</button>
          </div>
        ))}
      </div>
      <div className="sidebar-footer"><div className="avatar">ML</div><div><strong>Matthias Ling</strong><span>Free plan</span></div><button type="button" aria-label="More options"><Icon name="more" size={18} /></button></div>
    </aside>
  );
}

function Overview({ activeView }) {
  const tasks = [
    { title: 'Review project brief', meta: 'Today · Work', color: '#f59e0b' },
    { title: 'Plan the week ahead', meta: 'Today · Personal', color: '#7c6cf2' },
    { title: 'Send follow-up email', meta: 'Tomorrow · Work', color: '#f59e0b' },
  ];

  return (
    <main className="content">
      <div className="content-heading"><div><p className="eyebrow">Wednesday, December 17</p><h1>{activeView === 'Today' ? 'Good morning, Matthias' : activeView}</h1></div><button className="icon-button" type="button" aria-label="More options"><Icon name="more" /></button></div>
      <section className="focus-card"><div><span className="card-label">Your focus</span><h2>Make space for what matters.</h2><p>Start with one small, meaningful task.</p></div><div className="focus-progress"><strong>2</strong><span>of 5 tasks</span><div className="progress-track"><span /></div></div></section>
      <div className="section-heading main-section-heading"><h2>Today</h2><button type="button" className="text-button">View all</button></div>
      <section className="task-list">
        {tasks.map((task) => <button className="task-row" type="button" key={task.title}><span className="task-checkbox" /><span className="task-copy"><strong>{task.title}</strong><small><span className="project-dot" style={{ background: task.color }} />{task.meta}</small></span></button>)}
        <button className="add-task" type="button"><Icon name="plus" size={17} /> Add a task</button>
      </section>
    </main>
  );
}

function App() {
  const [activeView, setActiveView] = useState('Today');
  const [projects, setProjects] = useState([]);

  useEffect(() => {
    window.planner.projects.list().then(setProjects);
  }, []);

  async function createProject() {
    const name = window.prompt('Project name');
    if (!name?.trim()) return;
    try {
      const project = await window.planner.projects.create(name.trim(), projectColors[projects.length % projectColors.length]);
      setProjects((current) => [...current, project]);
      setActiveView(project.name);
    } catch {
      window.alert('A project with that name already exists.');
    }
  }

  async function renameProject(project) {
    const name = window.prompt('New project name', project.name);
    if (!name?.trim() || name.trim() === project.name) return;
    try {
      const updated = await window.planner.projects.rename(project.id, name.trim());
      setProjects((current) => current.map((item) => item.id === updated.id ? updated : item));
      if (activeView === project.name) setActiveView(updated.name);
    } catch {
      window.alert('A project with that name already exists.');
    }
  }

  async function deleteProject(project) {
    if (!window.confirm(`Permanently delete “${project.name}”?`)) return;
    await window.planner.projects.delete(project.id);
    setProjects((current) => current.filter((item) => item.id !== project.id));
    if (activeView === project.name) setActiveView('Today');
  }

  return <div className="app-shell"><Sidebar activeView={activeView} projects={projects} onSelect={setActiveView} onCreate={createProject} onRename={renameProject} onDelete={deleteProject} /><div className="page"><header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span>/</span><strong>{activeView}</strong></div><button className="search-button" type="button"><Icon name="search" size={17} /><span>Search</span><kbd>⌘ K</kbd></button></header><Overview activeView={activeView} /></div></div>;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
