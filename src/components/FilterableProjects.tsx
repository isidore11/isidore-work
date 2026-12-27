import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "../lib/projects";
import type { Domain } from "../data/domains";

function coverOf(p: Project): string | null {
	if (p.cover) return p.cover;
	const asset = p.assets.find((a) => a.type === "image" || a.thumb);
	if (!asset) return null;
	return asset.type === "image" ? asset.src : asset.thumb || null;
}

function isCurated(p: Project): boolean {
	return p.category === "Work" || Boolean(coverOf(p));
}

interface Props {
	projects: Project[];
	domains: Domain[];
	categories: string[];
}

const NAV_KEYS = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];

export default function FilterableProjects({ projects, domains, categories }: Props) {
	const [domain, setDomain] = useState<string | null>(null);
	const [category, setCategory] = useState<string | null>(null);
	const [visualsOnly, setVisualsOnly] = useState(false);
	const [showArchive, setShowArchive] = useState(false);
	const [q, setQ] = useState("");
	const domainRefs = useRef<(HTMLButtonElement | null)[]>([]);
	const categoryRefs = useRef<(HTMLButtonElement | null)[]>([]);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const d = params.get("domain");
		const c = params.get("category");
		const v = params.get("visuals");
		const a = params.get("archive");
		const query = params.get("q");
		if (d && domains.some((x) => x.slug === d)) setDomain(d);
		if (c && categories.includes(c)) setCategory(c);
		if (v === "1") setVisualsOnly(true);
		if (a === "1") setShowArchive(true);
		if (query) setQ(query);
	}, [domains, categories]);

	useEffect(() => {
		const params = new URLSearchParams();
		if (domain) params.set("domain", domain);
		if (category) params.set("category", category);
		if (visualsOnly) params.set("visuals", "1");
		if (showArchive) params.set("archive", "1");
		if (q.trim()) params.set("q", q.trim());
		const qs = params.toString();
		const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
		window.history.replaceState(null, "", next);
	}, [domain, category, visualsOnly, showArchive, q]);

	const domainSlugs = useMemo(() => domains.map((d) => d.slug), [domains]);

	const filtered = useMemo(() => {
		const needle = q.trim().toLowerCase();
		const allowArchive = showArchive || Boolean(needle || domain || category);
		return projects.filter((p) => {
			if (!allowArchive && !isCurated(p)) return false;
			if (domain && p.domain !== domain) return false;
			if (category && p.category !== category) return false;
			if (visualsOnly && !coverOf(p)) return false;
			if (needle) {
				const hay = [p.name, p.summary, p.course, p.org, p.tags.join(" "), p.tools?.join(" ") || ""].join(" ").toLowerCase();
				if (!hay.includes(needle)) return false;
			}
			return true;
		});
	}, [projects, domain, category, visualsOnly, showArchive, q]);

	const grouped = useMemo(() => {
		return domains
			.map((d) => {
				const items = filtered.filter((p) => p.domain === d.slug);
				const visualItems = items.filter((p) => Boolean(coverOf(p)));
				const textItems = items.filter((p) => !coverOf(p));
				return { domain: d, visualItems, textItems };
			})
			.filter((g) => g.visualItems.length > 0 || g.textItems.length > 0);
	}, [domains, filtered]);

	const pick = (cur: string | null, next: string, setter: (v: string | null) => void) => {
		setter(cur === next ? null : next);
	};

	const onRadioKeys = (
		e: React.KeyboardEvent,
		list: string[],
		cur: string | null,
		setter: (v: string | null) => void,
		refs: React.MutableRefObject<(HTMLButtonElement | null)[]>,
	) => {
		if (!NAV_KEYS.includes(e.key)) return;
		e.preventDefault();
		const idx = cur ? list.indexOf(cur) : 0;
		let nextIdx = idx;
		if (e.key === "ArrowRight" || e.key === "ArrowDown") nextIdx = (idx + 1) % list.length;
		else if (e.key === "ArrowLeft" || e.key === "ArrowUp") nextIdx = (idx - 1 + list.length) % list.length;
		else if (e.key === "Home") nextIdx = 0;
		else if (e.key === "End") nextIdx = list.length - 1;
		setter(list[nextIdx]);
		refs.current[nextIdx]?.focus();
	};

	const anyFilter = Boolean(domain || category || visualsOnly || q.trim());
	const clearAll = () => {
		setDomain(null);
		setCategory(null);
		setVisualsOnly(false);
		setQ("");
	};

	return (
		<div className="catalog">
			<div className="filter-bar">
				<div className="filter-row-top">
					<input
						type="search"
						className="filter-search"
						placeholder="Search projects, tools, courses..."
						value={q}
						onChange={(e) => setQ(e.target.value)}
						aria-label="Search projects"
					/>
					<button
						type="button"
						className={"chip cat" + (visualsOnly ? " on" : "")}
						aria-pressed={visualsOnly}
						onClick={() => setVisualsOnly((v) => !v)}
					>
						Visuals only
					</button>
					<button
						type="button"
						className={"chip cat" + (showArchive ? " on" : "")}
						aria-pressed={showArchive}
						onClick={() => setShowArchive((v) => !v)}
					>
						{showArchive ? "All archive" : `Show archive (${projects.length})`}
					</button>
					{anyFilter ? (
						<button type="button" className="chip clear" onClick={clearAll}>
							Clear &times;
						</button>
					) : null}
					<span className="result-count" role="status" aria-live="polite">
						{filtered.length} project{filtered.length === 1 ? "" : "s"}
					</span>
				</div>

				<div className="filter-row-chips">
					<div
						className="chip-row"
						role="radiogroup"
						aria-label="Filter by domain"
						onKeyDown={(e) => onRadioKeys(e, domainSlugs, domain, setDomain, domainRefs)}
					>
						{domains.map((d, i) => {
							const on = domain === d.slug;
							return (
								<button
									key={d.slug}
									ref={(el) => { domainRefs.current[i] = el; }}
									type="button"
									className={"chip" + (on ? " on" : "")}
									role="radio"
									aria-checked={on}
									tabIndex={on || (domain === null && i === 0) ? 0 : -1}
									style={on ? { background: d.color, borderColor: d.color, color: "#fff" } : undefined}
									onClick={() => pick(domain, d.slug, setDomain)}
								>
									{d.label}
								</button>
							);
						})}
					</div>
					<div
						className="chip-row"
						role="radiogroup"
						aria-label="Filter by category"
						onKeyDown={(e) => onRadioKeys(e, categories, category, setCategory, categoryRefs)}
					>
						{categories.map((c, i) => {
							const on = category === c;
							return (
								<button
									key={c}
									ref={(el) => { categoryRefs.current[i] = el; }}
									type="button"
									className={"chip cat" + (on ? " on" : "")}
									role="radio"
									aria-checked={on}
									tabIndex={on || (category === null && i === 0) ? 0 : -1}
									onClick={() => pick(category, c, setCategory)}
								>
									{c}
								</button>
							);
						})}
					</div>
				</div>
			</div>

			{grouped.length === 0 ? (
				<p className="empty">No projects match those filters.</p>
			) : (
				grouped.map((g) => (
					<section key={g.domain.slug} className="domain-section">
						<div className="domain-head" style={{ borderColor: g.domain.color }}>
							<h2 style={{ color: g.domain.color }}>{g.domain.label}</h2>
							<p>{g.domain.blurb}</p>
						</div>
						{g.visualItems.length > 0 ? (
							<div className="project-grid">
								{g.visualItems.map((p) => (
									<Card key={p.slug} p={p} color={p.accentColor || g.domain.color} />
								))}
							</div>
						) : null}
						{g.textItems.length > 0 ? (
							<div className="archive-list">
								{g.textItems.map((p) => (
									<ArchiveRow key={p.slug} p={p} color={p.accentColor || g.domain.color} />
								))}
							</div>
						) : null}
					</section>
				))
			)}
		</div>
	);
}

function Card({ p, color }: { p: Project; color: string }) {
	const coverSrc = coverOf(p);
	const meta = [p.date.slice(0, 4), p.category, p.effort].filter(Boolean);
	return (
		<a href={`/projects/${p.slug}`} className="project-card">
			{coverSrc ? (
				<div className="card-media">
					<img src={coverSrc} alt="" loading="lazy" />
				</div>
			) : (
				<div className="card-accent" style={{ background: color }} aria-hidden="true" />
			)}
			<div className="card-body">
				<div className="card-meta">
					{meta.map((part, i) => (
						<Fragment key={`${i}-${part}`}>
							{i > 0 ? <span>·</span> : null}
							<span>{part}</span>
						</Fragment>
					))}
					{p.status ? <span className="status-pill">{p.status}</span> : null}
				</div>
				<h3>{p.name}</h3>
				{p.summary ? <p className="card-summary">{p.summary}</p> : null}
				{p.tags.length ? (
					<div className="card-tags">
						{p.tags.slice(0, 4).map((t) => (
							<span key={t} className="tag">{t}</span>
						))}
					</div>
				) : null}
			</div>
		</a>
	);
}

function ArchiveRow({ p, color }: { p: Project; color: string }) {
	const meta = [p.date.slice(0, 4), p.category, p.effort].filter(Boolean);
	return (
		<a href={`/projects/${p.slug}`} className="archive-row">
			<span className="card-accent-strip" style={{ background: color }} aria-hidden="true" />
			<div className="archive-row-body">
				<div className="archive-row-title">{p.name}</div>
				{p.summary ? <div className="archive-row-summary">{p.summary}</div> : null}
			</div>
			<div className="card-meta archive-row-meta">
				{meta.join(" · ")}
			</div>
		</a>
	);
}
