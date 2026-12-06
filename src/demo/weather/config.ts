// The weather demo config: one hat (the weatherman) with four tools (setRange, then getWeather and getEquipment from weather.ts, and addEquipment)
// and two quests (collect the weather of every day in the range into the report, then confirm the equipment to bring, which the agent marks with setDone).

import { ConfigComposer, type HatComposer } from "../../helper/composer.js";
import type { Config } from "../../models/index.js";
import type { Quest } from "../../models/misc.js";
import type { Tool } from "../../models/tools.js";
import { getEquipment, getWeather, type WeatherReportState } from "./weather.js";

// ---------------------------------------------------------------- range

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Whether `day` is a real calendar day written as YYYY-MM-DD. */
const isDay = (day: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);

/** Every day of the range inclusive, as YYYY-MM-DD (empty while the range is not set). */
function daysInRange(range: WeatherReportState["range"]): string[] {
    const days: string[] = [];
    if (!range) return days;
    const end = Date.parse(range.rangeTo);
    for (let ms = Date.parse(range.rangeFrom); ms <= end; ms += MS_PER_DAY) days.push(new Date(ms).toISOString().slice(0, 10));
    return days;
}

const missingDays = (state: Readonly<WeatherReportState>) =>
    daysInRange(state.range).filter((day) => !(day in state.reportByDay));

/** The list with `items` added, each written once: trimmed, lower case, and skipping what is already there. */
const withItems = (list: readonly string[], items: readonly string[]) =>
    [...new Set([...list, ...items.map((item) => item.trim().toLowerCase()).filter(Boolean)])];

// ---------------------------------------------------------------- tools

const setRange: Tool<{ rangeFrom: string; rangeTo: string }, WeatherReportState> = {
    name: "setRange",
    description:
        "Set the range of days to report, both ends included. Do this first: getWeather only works for days inside the range. " +
        "Setting a new range drops the reported days that fall outside it, and empties equipmentsToBring (ask getEquipment again for the days in the new range).",
    paramsSchema: {
        type: "object",
        properties: {
            rangeFrom: { type: "string", description: "First day of the range, in YYYY-MM-DD, e.g. 2026-12-01" },
            rangeTo: { type: "string", description: "Last day of the range, in YYYY-MM-DD, on or after rangeFrom" },
        },
        required: ["rangeFrom", "rangeTo"],
    },
    invoke: async ({ rangeFrom, rangeTo }) => {
        if (!isDay(rangeFrom) || !isDay(rangeTo)) {
            return { status: "failed", reason: `"${rangeFrom}" and "${rangeTo}" must both be real days written as YYYY-MM-DD` };
        }
        if (rangeFrom > rangeTo) return { status: "failed", reason: `rangeFrom ${rangeFrom} is after rangeTo ${rangeTo}` };
        const range = { rangeFrom, rangeTo };
        const inRange = new Set(daysInRange(range));
        return {
            status: "success:update",
            apply: (prev) => ({
                range,
                reportByDay: Object.fromEntries(Object.entries(prev.reportByDay).filter(([day]) => inRange.has(day))),
                equipmentsToBring: [],
                equipmentConfirmed: false,
            }),
        };
    },
};

const getWeatherTool: Tool<{ day: string }, WeatherReportState> = {
    name: "getWeather",
    description:
        "Look up the weather of one day and write it into the report. The range must be set first (setRange) and the day must be inside it. " +
        "Calling it again for a day that is already reported just writes the same report again.",
    paramsSchema: {
        type: "object",
        properties: { day: { type: "string", description: "The day to look up, in YYYY-MM-DD, e.g. 2026-12-03" } },
        required: ["day"],
    },
    invoke: async ({ day }, prevState) => {
        if (!prevState.range) return { status: "failed", reason: "The range is not set yet: call setRange first" };
        if (!daysInRange(prevState.range).includes(day)) {
            return {
                status: "failed",
                reason: `"${day}" is not a day in the range ${prevState.range.rangeFrom} to ${prevState.range.rangeTo} (use YYYY-MM-DD)`,
            };
        }
        const { condition, temperature } = getWeather(day);
        return {
            status: "success:update",
            apply: (prev) => ({ reportByDay: { ...prev.reportByDay, [day]: `${condition}, ${temperature}°C` } }),
        };
    },
};

const getEquipmentTool: Tool<{ day: string }, WeatherReportState> = {
    name: "getEquipment",
    description:
        "Look up the equipment to bring on one day, from that day's weather, and add it to equipmentsToBring (each item is listed once, even if several days need it). " +
        "The range must be set first (setRange) and the day must be inside it.",
    paramsSchema: {
        type: "object",
        properties: { day: { type: "string", description: "The day to get the equipment for, in YYYY-MM-DD, e.g. 2026-12-03" } },
        required: ["day"],
    },
    invoke: async ({ day }, prevState) => {
        if (!prevState.range) return { status: "failed", reason: "The range is not set yet: call setRange first" };
        if (!daysInRange(prevState.range).includes(day)) {
            return {
                status: "failed",
                reason: `"${day}" is not a day in the range ${prevState.range.rangeFrom} to ${prevState.range.rangeTo} (use YYYY-MM-DD)`,
            };
        }
        const equipment = getEquipment(getWeather(day));
        return {
            status: "success:update",
            apply: (prev) => ({ equipmentsToBring: withItems(prev.equipmentsToBring, equipment), equipmentConfirmed: false }),
        };
    },
};

const addEquipment: Tool<{ items: string[] }, WeatherReportState> = {
    name: "addEquipment",
    description:
        "Add items of your own to equipmentsToBring, for what getEquipment does not suggest. " +
        "An item already in the list is not added again (names are compared in lower case, ignoring surrounding spaces).",
    paramsSchema: {
        type: "object",
        properties: {
            items: {
                type: "array",
                items: { type: "string" },
                description: "The equipment to add, e.g. [\"sunglasses\", \"water-bottle\"]",
            },
        },
        required: ["items"],
    },
    invoke: async ({ items }, prevState) => {
        if (!Array.isArray(items) || items.some((item) => typeof item !== "string")) {
            return { status: "failed", reason: "items must be a list of item names, e.g. [\"sunglasses\"]" };
        }
        const added = withItems([], items).filter((item) => !prevState.equipmentsToBring.includes(item));
        if (!added.length) return { status: "failed", reason: "Nothing to add: no item given, or all of them are already in equipmentsToBring" };
        return {
            status: "success:update",
            apply: (prev) => ({ equipmentsToBring: withItems(prev.equipmentsToBring, added), equipmentConfirmed: false }),
        };
    },
};

// Each tool has its own params type, hence `any` for the list.
const weatherTools: Tool<any, WeatherReportState>[] = [setRange, getWeatherTool, getEquipmentTool, addEquipment];

// ---------------------------------------------------------------- hat

const initialState: WeatherReportState = {
    reportByDay: {},
    range: null,
    equipmentsToBring: [],
    equipmentConfirmed: false,
};

const weatherman: HatComposer<WeatherReportState> = {
    name: "weatherman",
    description: "Wear this to set the report's range, collect the weather of each day in it and list the equipment to bring.",
    llmModelName: "qwen",
    getBaselineContext: async (state) => {
        if (!state.range) {
            return [
                "You are the weatherman.",
                "The range of days to report is not set yet: call setRange first with the first and last day the user asks for.",
            ].join("\n");
        }
        const missing = missingDays(state);
        return [
            "You are the weatherman.",
            `Collect the weather of every day from ${state.range.rangeFrom} to ${state.range.rangeTo} (both included) into the report, one getWeather call per day. If equipment is asked for, call getEquipment once per day too. Use addEquipment for extra items.`,
            missing.length
                ? `Days still missing from the report: ${missing.join(", ")}`
                : "Every day in the range is in the report: complete the 'collect' quest.",
            state.equipmentConfirmed
                ? "The equipment list is confirmed."
                : `Equipment to bring so far: ${state.equipmentsToBring.join(", ") || "none"}. Once getEquipment has been called for every day (and addEquipment for any extras), confirm it with the 'equip' quest.`,
        ].join("\n");
    },
    toolNames: weatherTools.map((t) => t.name),
    recommendedQuestNames: ["collect", "equip"],
};

// ---------------------------------------------------------------- quest

const collect: Quest<WeatherReportState> = {
    name: "collect",
    description: "Collect the weather of every day from the range's start to its end",
    requiredQuestNames: [],
    suggestedHatNames: [], // weatherman, from recommendedQuestNames
    definitionOfDone: ["The range is set, and every day in it (both ends included) has an entry in reportByDay"],
    isDone: (state) => state.range !== null && missingDays(state).length === 0,
};

/** The agent alone knows when the equipment list is complete: it marks that with CF_markQuestAsCompleted (setDone). */
const equip: Quest<WeatherReportState> = {
    name: "equip",
    description: "Make sure the equipment to bring over the range is listed, and confirm the list is complete",
    requiredQuestNames: ["collect"],
    suggestedHatNames: [], // weatherman, from recommendedQuestNames
    definitionOfDone: [
        "getEquipment has been called for every day in the range, so equipmentsToBring holds what each day's weather needs (addEquipment for any extra item)",
        "equipmentsToBring is not empty",
        "The list is confirmed with CF_markQuestAsCompleted('equip'); any later change to the list clears the confirmation",
    ],
    // equipmentConfirmed is the mark; it only counts while there is a range and something to bring
    isDone: (state) => state.equipmentConfirmed && state.range !== null && state.equipmentsToBring.length > 0,
    setDone: (state) => ({ ...state, equipmentConfirmed: true }),
};

// ---------------------------------------------------------------- config

/** JSON Schema of WeatherReportState, given to the LLM so it can read the state. */
const weatherStateSchema = {
    type: "object",
    description: "The weather report being collected for a range of days.",
    properties: {
        reportByDay: {
            type: "object",
            description: "The report so far: the weather of each collected day, keyed by day (YYYY-MM-DD), e.g. \"sunny, 25°C\".",
            additionalProperties: { type: "string" },
        },
        equipmentsToBring: {
            type: "array",
            description: "The equipment to bring over the whole range, each item once. Filled by getEquipment and addEquipment, emptied by setRange.",
            items: { type: "string" },
        },
        equipmentConfirmed: {
            type: "boolean",
            description: "Whether the equipment list is confirmed as complete (the 'equip' quest). Any change to equipmentsToBring clears it.",
        },
        range: {
            type: ["object", "null"],
            description: "The days to report, both ends included. null until it is set with setRange.",
            properties: {
                rangeFrom: { type: "string", description: "First day of the range, YYYY-MM-DD." },
                rangeTo: { type: "string", description: "Last day of the range, YYYY-MM-DD." },
            },
        },
    },
};

const composer = new ConfigComposer<WeatherReportState>()
    .appendTools(weatherTools)
    .addHat(weatherman)
    .addQuest(collect)
    .addQuest(equip);

export const weatherConfig: Config<WeatherReportState> = {
    ...composer.build("weatherman", initialState),
    stateSchema: weatherStateSchema,
};
