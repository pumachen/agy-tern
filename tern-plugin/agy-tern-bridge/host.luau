-- Host half of agy-tern-bridge:
-- 1. Persistent Mission Control block (`agy-tern-bridge.mission-control`) visible across Desktop, Web, and Mobile.
-- 2. Native Tern command lens (`agy-tern-bridge.agy-cli`) for `agy usage`, `agy conversations list`, `agy mcp list`, and `agy plugin list`.

local ui = tern.ui

local function contains_ci(haystack: string?, needle: string): boolean
	if not haystack or haystack == "" then
		return false
	end
	return string.find(string.lower(haystack), string.lower(needle), 1, true) ~= nil
end

local function trim(s: string): string
	return (string.gsub(s, "^%s*(.-)%s*$", "%1"))
end

local function path_basename(path: string?): string
	if not path or path == "" then
		return "workspace"
	end
	local cleaned = string.gsub(path, "[/\\]+$", "")
	if cleaned == "" then
		return "/"
	end
	return string.match(cleaned, "([^/\\]+)$") or cleaned
end

local function is_agy_pane(p: any): boolean
	if type(p) ~= "table" then
		return false
	end
	if contains_ci(p.program, "agy-tern") then
		return true
	end
	if contains_ci(p.title, "agy-tern") then
		return true
	end
	return false
end

local function classify_pane_state(p: any): string
	if contains_ci(p.title, "approval") or contains_ci(p.title, "waiting") or contains_ci(p.title, "blocked") then
		return "waiting"
	end
	if p.busy or contains_ci(p.title, "working") or contains_ci(p.title, "thinking") then
		return "working"
	end
	return "idle"
end

type ManagedPane = {
	pane: number,
	workspace: string,
	cwd: string,
	title: string,
	state: string,
}

local function snapshot_agy_panes(self_pane_id: number?): { ManagedPane }
	local ok, all_panes = pcall(function()
		return tern.pane.list()
	end)
	if not ok or type(all_panes) ~= "table" then
		return {}
	end
	local out: { ManagedPane } = {}
	for _, p in all_panes do
		if type(p) == "table" and type(p.pane) == "number" and p.pane ~= self_pane_id and is_agy_pane(p) then
			local cwd = if type(p.cwd) == "string" and p.cwd ~= "" then p.cwd else ""
			local title = if type(p.title) == "string" and p.title ~= "" then p.title else "agy-tern"
			table.insert(out, {
				pane = p.pane,
				workspace = path_basename(cwd),
				cwd = cwd,
				title = title,
				state = classify_pane_state(p),
			})
		end
	end
	table.sort(out, function(a, b)
		local rank = function(st: string): number
			if st == "waiting" then
				return 0
			elseif st == "working" then
				return 1
			end
			return 2
		end
		local ra = rank(a.state)
		local rb = rank(b.state)
		if ra ~= rb then
			return ra < rb
		end
		return a.pane < b.pane
	end)
	return out
end

local active_blocks: { [number]: { cx: any, state: any } } = {}

local function refresh_all_blocks()
	for pane_id, entry in active_blocks do
		entry.state.panes = snapshot_agy_panes(pane_id)
		pcall(function()
			entry.cx:render()
		end)
	end
end

tern.on("title", function(_ev, _cx)
	refresh_all_blocks()
end)

tern.on("cwd", function(_ev, _cx)
	refresh_all_blocks()
end)

tern.on("pane_exited", function(ev, _cx)
	if ev and type(ev.pane) == "number" then
		active_blocks[ev.pane] = nil
	end
	refresh_all_blocks()
end)

local function filter_panes(panes: { ManagedPane }, filter: string): { ManagedPane }
	if filter == "all" then
		return panes
	end
	local out: { ManagedPane } = {}
	for _, item in panes do
		if filter == "waiting" and item.state == "waiting" then
			table.insert(out, item)
		elseif filter == "active" and (item.state == "working" or item.state == "waiting") then
			table.insert(out, item)
		end
	end
	return out
end

local function status_badge(state: string): any
	if state == "waiting" then
		return ui.badge("Waiting approval", "warning")
	elseif state == "working" then
		return ui.badge("Working", "accent")
	end
	return ui.badge("Idle", "muted")
end

local function focus_pane_via_cli(pane_id: number, cx: any)
	tern.process.run({ "tern", "focus", tostring(pane_id) }, { timeout_ms = 2000 }, function(res)
		if res.status ~= 0 then
			cx:toast("warn", "Could not focus pane #" .. tostring(pane_id), trim(res.stderr))
		end
	end)
end

local function launch_new_agy_tab(cwd: string?, cx: any)
	local cmd = { "tern", "new", "tab" }
	if cwd and cwd ~= "" then
		table.insert(cmd, "--cwd")
		table.insert(cmd, cwd)
	end
	table.insert(cmd, "--")
	table.insert(cmd, "agy-tern")
	tern.process.run(cmd, { timeout_ms = 3000 }, function(res)
		if res.status == 0 then
			cx:toast("info", "Launched new agy-tern tab")
			refresh_all_blocks()
		else
			cx:toast("error", "Failed to launch agy-tern", trim(res.stderr))
		end
	end)
end

tern.block.define("mission-control", {
	mode = "screen",
	font = "sans",
	init = function(cx, _args, saved)
		local state = {
			filter = if type(saved) == "table" and type(saved.filter) == "string" then saved.filter else "all",
			selected = if type(saved) == "table" and type(saved.selected) == "string" then saved.selected else nil,
			panes = snapshot_agy_panes(cx.pane),
		}
		active_blocks[cx.pane] = { cx = cx, state = state }
		return state
	end,
	save = function(state)
		return {
			filter = state.filter,
			selected = state.selected,
		}
	end,
	title = function(state)
		local count = #state.panes
		if count == 0 then
			return "Antigravity Mission Control"
		end
		return "Antigravity Mission Control (" .. tostring(count) .. ")"
	end,
	view = function(state, cx)
		local panes: { ManagedPane } = state.panes
		local working = 0
		local waiting = 0
		local idle = 0
		for _, item in panes do
			if item.state == "waiting" then
				waiting += 1
			elseif item.state == "working" then
				working += 1
			else
				idle += 1
			end
		end

		local visible = filter_panes(panes, state.filter)
		local selected_item: ManagedPane? = nil
		for _, item in visible do
			if tostring(item.pane) == state.selected then
				selected_item = item
				break
			end
		end
		if not selected_item and #visible > 0 then
			selected_item = visible[1]
			state.selected = tostring(selected_item.pane)
		end

		local rows = {}
		for _, item in visible do
			table.insert(rows, {
				id = tostring(item.pane),
				cells = {
					{ ui.span("#" .. tostring(item.pane), "mono muted") },
					{ ui.span(item.workspace, "strong") },
					status_badge(item.state),
					{ ui.span(item.title, "muted") },
					if item.cwd ~= "" then { ui.path(item.cwd) } else { ui.span("-", "muted") },
				},
			})
		end

		local cols = {
			{ id = "pane", head = "Pane", mono = true, priority = 3 },
			{ id = "workspace", head = "Workspace", priority = 5 },
			{ id = "status", head = "Status", priority = 5 },
			{ id = "title", head = "Session", grow = 1, truncate = "end", priority = 2 },
			{ id = "cwd", head = "Directory", truncate = "start", priority = 1 },
		}

		local toolbar = ui.row({
			ui.button("All (" .. tostring(#panes) .. ")", {
				key = "flt-all",
				size = "sm",
				variant = if state.filter == "all" then "primary" else "quiet",
				actions = { click = "filter=all" },
			}),
			ui.button("Active (" .. tostring(working + waiting) .. ")", {
				key = "flt-active",
				size = "sm",
				variant = if state.filter == "active" then "primary" else "quiet",
				actions = { click = "filter=active" },
			}),
			ui.button("Waiting (" .. tostring(waiting) .. ")", {
				key = "flt-waiting",
				size = "sm",
				variant = if state.filter == "waiting" then "primary" else "quiet",
				actions = { click = "filter=waiting" },
			}),
			ui.button("Refresh", {
				key = "btn-refresh",
				size = "sm",
				variant = "default",
				actions = { click = "refresh" },
			}),
			ui.button("New agy-tern tab", {
				key = "btn-new",
				size = "sm",
				variant = "default",
				actions = { click = "launch-new" },
			}),
		})

		local children: { any } = {
			ui.stats({
				{ label = "Total agy-tern", value = tostring(#panes) },
				{ label = "Working", value = tostring(working) },
				{ label = "Waiting approval", value = tostring(waiting) },
				{ label = "Idle", value = tostring(idle) },
			}),
			toolbar,
			ui.table(cols, rows, {
				selectable = true,
				selected = state.selected,
				empty = "No active agy-tern panes matched. Press n or click New agy-tern tab to start one.",
			}),
		}

		if selected_item then
			local detail_actions = ui.row({
				ui.button("Focus pane #" .. tostring(selected_item.pane), {
					key = "act-focus",
					size = "sm",
					variant = "primary",
					actions = { click = "focus=" .. tostring(selected_item.pane) },
				}),
				ui.button("Interrupt (Esc)", {
					key = "act-stop",
					size = "sm",
					variant = "danger",
					actions = { click = "stop=" .. tostring(selected_item.pane) },
				}),
				ui.button("Copy directory", {
					key = "act-copy-cwd",
					size = "sm",
					variant = "quiet",
					actions = { click = "copy-cwd" },
				}),
			})
			table.insert(
				children,
				ui.card({ ui.span("Selected pane #" .. tostring(selected_item.pane) .. " (" .. selected_item.workspace .. ")", "strong") }, {
					ui.kv({
						{ "Title", { ui.span(selected_item.title) } },
						{ "Status", { ui.span(selected_item.state) } },
						{ "Directory", { ui.span(if selected_item.cwd ~= "" then selected_item.cwd else "(unknown)", "code") } },
					}),
					detail_actions,
				})
			)
		end

		table.insert(
			children,
			ui.text({ ui.span("Up/Down select pane · Enter focus · r refresh · n launch new agy-tern tab", "muted") })
		)

		return {
			main = ui.col(children),
		}
	end,
	event = function(state, ev, cx)
		if ev.ev == "select" and type(ev.item) == "string" then
			state.selected = ev.item
			return
		end
		if ev.ev == "activate" and type(ev.item) == "string" then
			local pid = tonumber(ev.item)
			if pid then
				focus_pane_via_cli(pid, cx)
			end
			return
		end
		if ev.ev == "action" then
			local act = ev.act
			if act == "refresh" then
				state.panes = snapshot_agy_panes(cx.pane)
				return
			elseif act == "launch-new" then
				launch_new_agy_tab(cx.cwd, cx)
				return
			elseif act == "copy-cwd" then
				for _, item in state.panes do
					if tostring(item.pane) == state.selected and item.cwd ~= "" then
						cx:copy(item.cwd)
						cx:toast("info", "Copied directory", item.cwd)
						break
					end
				end
				return
			elseif act == "filter" and type(ev.value) == "string" then
				state.filter = ev.value
				return
			elseif act == "focus" then
				local pid = tonumber(ev.value)
				if pid then
					focus_pane_via_cli(pid, cx)
				end
				return
			elseif act == "stop" then
				local pid = tonumber(ev.value)
				if pid then
					tern.pane.write(pid, string.char(27))
					cx:toast("info", "Sent Esc interrupt to pane #" .. tostring(pid))
				end
				return
			end
		end
	end,
	key = function(state, key, cx): boolean?
		local visible = filter_panes(state.panes, state.filter)
		if key.name == "r" and not key.ctrl and not key.alt and not key.meta then
			state.panes = snapshot_agy_panes(cx.pane)
			return true
		end
		if key.name == "n" and not key.ctrl and not key.alt and not key.meta then
			launch_new_agy_tab(cx.cwd, cx)
			return true
		end
		if (key.name == "up" or key.name == "down") and #visible > 0 then
			local idx = 1
			for i, item in visible do
				if tostring(item.pane) == state.selected then
					idx = i
					break
				end
			end
			local delta = if key.name == "up" then -1 else 1
			local next_idx = ((idx - 1 + delta) % #visible) + 1
			state.selected = tostring(visible[next_idx].pane)
			return true
		end
		if key.name == "enter" and state.selected then
			local pid = tonumber(state.selected)
			if pid then
				focus_pane_via_cli(pid, cx)
				return true
			end
		end
		return false
	end,
})

-- Native Command Lens for `agy usage`, `agy conversations list`, `agy mcp list`, and `agy plugin list`.
local function parse_usage_rows(lines: { string }): { { group: string, pct: number, pct_text: string, reset: string } }
	local out = {}
	for _, raw in lines do
		local line = trim(raw)
		if line ~= "" and not string.match(line, "^[-=+]+$") then
			local left, pct_str, right = string.match(line, "^(.-)%s+(%d+%.?%d*)%%%s*(.*)$")
			if left and pct_str then
				local group = trim(string.gsub(left, "[│|]+$", ""))
				local reset = trim(string.gsub(right or "", "^[│|%s%-]+", ""))
				local pct = tonumber(pct_str)
				if group ~= "" and pct and pct >= 0 and pct <= 100 then
					table.insert(out, {
						group = group,
						pct = pct,
						pct_text = pct_str .. "%",
						reset = if reset ~= "" then reset else "-",
					})
				end
			end
		end
	end
	return out
end

local function parse_tabular_rows(lines: { string }): { { string } }
	local out = {}
	for _, raw in lines do
		local line = trim(raw)
		if line ~= "" and not string.match(line, "^[-=+]+$") then
			local parts = {}
			for seg in string.gmatch(line, "[^%s]+") do
				table.insert(parts, seg)
			end
			if #parts >= 2 then
				table.insert(out, parts)
			end
		end
	end
	return out
end

tern.lens.define("agy-cli", {
	open = function(run, _cx)
		local sub = if run.args and #run.args >= 1 then string.lower(run.args[1]) else ""
		return {
			sub = sub,
			cwd = run.cwd,
			lines = {} :: { string },
			status = nil :: number?,
		}
	end,
	line = function(state, l)
		if #state.lines < 400 then
			table.insert(state.lines, l.text)
		end
	end,
	finish = function(state, status)
		state.status = status
	end,
	view = function(state)
		if state.status ~= nil and state.status ~= 0 then
			return nil
		end
		if #state.lines == 0 then
			return nil
		end

		if state.sub == "usage" then
			local quotas = parse_usage_rows(state.lines)
			if #quotas == 0 then
				return nil
			end
			local tightest = quotas[1]
			for _, q in quotas do
				if q.pct < tightest.pct then
					tightest = q
				end
			end
			local rows = {}
			for _, q in quotas do
				table.insert(rows, {
					{ ui.span(q.group, "strong") },
					ui.meter_cell(q.pct / 100, { warn = 0.35, bad = 0.15 }),
					{ ui.span(q.pct_text, "num") },
					{ ui.span(q.reset, "muted") },
				})
			end
			return ui.col({
				ui.stats({
					{ label = "Quota groups", value = tostring(#quotas) },
					{ label = "Tightest remaining", value = tightest.pct_text, sub = tightest.group },
				}),
				ui.table({
					{ id = "group", head = "Model / Group", grow = 1, priority = 5 },
					{ id = "meter", head = "Remaining", priority = 4 },
					{ id = "pct", head = "%", align = "right", mono = true, priority = 5 },
					{ id = "reset", head = "Reset", priority = 2 },
				}, rows),
			})
		end

		if state.sub == "mcp" or state.sub == "plugin" or state.sub == "conversations" then
			local parsed = parse_tabular_rows(state.lines)
			if #parsed < 2 then
				return nil
			end
			local rows = {}
			for i = 1, math.min(#parsed, 120) do
				local parts = parsed[i]
				local first = parts[1] or ""
				local second = parts[2] or ""
				local rest = ""
				if #parts > 2 then
					rest = table.concat(parts, " ", 3)
				end
				local lower_second = string.lower(second)
				local badge_cell: any = { ui.span(second, "muted") }
				if lower_second == "enabled" or lower_second == "active" or lower_second == "connected" then
					badge_cell = ui.badge(second, "success")
				elseif lower_second == "disabled" or lower_second == "off" then
					badge_cell = ui.badge(second, "muted")
				elseif lower_second == "error" or lower_second == "failed" then
					badge_cell = ui.badge(second, "error")
				end
				table.insert(rows, {
					{ ui.span(first, "strong mono") },
					badge_cell,
					{ ui.span(if rest ~= "" then rest else "-", "muted") },
				})
			end
			return ui.card({ ui.span("agy " .. state.sub .. " (" .. tostring(#rows) .. " rows)", "strong") }, {
				ui.table({
					{ id = "name", head = "Item", mono = true, priority = 5 },
					{ id = "status", head = "Status / Size", priority = 4 },
					{ id = "detail", head = "Details", grow = 1, truncate = "end", priority = 2 },
				}, rows),
			})
		end

		return nil
	end,
})
