// The weather demo config: two hats and three quests.
//  - weatherman: setRange and getWeather (quests setTimeline, then gatherWeather)
//  - logistic: getEquipment, responsible of the equipment (quest prepareEquipment, which the agent marks with setDone)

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

/** Every item getEquipment gave, across all days, as a flat string[] with each item listed once. */
const summarizeEquipments = (equipmentByDay: Readonly<Record<string, readonly string[]>>): string[] =>
    withItems([], Object.values(equipmentByDay).flat());

/** The days of the range getEquipment has not been called for yet. */
const missingEquipmentDays = (state: Readonly<WeatherReportState>) =>
    daysInRange(state.range).filter((day) => !(day in state.equipmentByDay));

// ---------------------------------------------------------------- tools

const setRange: Tool<{ rangeFrom: string; rangeTo: string }, WeatherReportState> = {
    name: "setRange",
    description:
        "Set the range of days to report, both ends included. Do this first: getWeather only works for days inside the range. " +
        "Setting a new range drops the reported days that fall outside it, and clears the equipment already picked",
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
                equipmentByDay: {},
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
        "Look up the equipment to bring on one day, from that day's weather, and record it in equipmentByDay for that day. " +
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
            apply: (prev) => ({
                equipmentByDay: { ...prev.equipmentByDay, [day]: equipment },
                equipmentConfirmed: false,
            }),
        };
    },
};

// Each tool has its own params type, hence `any` for the list.
const weatherTools: Tool<any, WeatherReportState>[] = [setRange, getWeatherTool, getEquipmentTool];

// ---------------------------------------------------------------- hats

const initialState: WeatherReportState = {
    reportByDay: {},
    range: null,
    equipmentByDay: {},
    equipmentConfirmed: false,
};

const weatherman: HatComposer<WeatherReportState> = {
    name: "weatherman",
    description: "Wear this to set the timeline (the range of days) and gather the weather report of each day in it.",
    llmModelName: "qwen",
    getBaselineContext: async (state) => {
        if (!state.range) {
            return [
                "You are the weatherman.",
                "The timeline is not set yet: call setRange first with the first and last day the user asks for.",
            ].join("\n");
        }
        const missing = missingDays(state);
        return [
            "You are the weatherman.",
            `The timeline is ${state.range.rangeFrom} to ${state.range.rangeTo} (both included). Gather the weather of every day in it into the report, one getWeather call per day. The equipment is not yours: the logistic takes care of it.`,
            missing.length
                ? `Days still missing from the report: ${missing.join(", ")}`
                : "Every day in the timeline is in the report: complete the 'gatherWeather' quest.",
        ].join("\n");
    },
    toolNames: [setRange.name, getWeatherTool.name],
    recommendedQuestNames: ["setTimeline", "gatherWeather"],
};

const logistic: HatComposer<WeatherReportState> = {
    name: "logistic",
    description: "Wear this to prepare the equipment to bring over the timeline, once its weather is gathered.",
    llmModelName: "qwen", // shares the weatherman's model
    getBaselineContext: async (state) => {
        if (!state.range) return "You are the logistic. The timeline is not set yet: the weatherman has to set it before any equipment can be prepared.";
        const weatherByDay = daysInRange(state.range).map((day) => `  ${day}: ${state.reportByDay[day] ?? "no weather reported"}`);
        const missing = missingEquipmentDays(state);
        return [
            "You are the logistic, responsible of the equipment to bring.",
            `The timeline is ${state.range.rangeFrom} to ${state.range.rangeTo} (both included). Given the weather of each day below, pick the equipment needed for every listed day: call getEquipment once per day, none skipped. The list only holds what getEquipment returns: never name an item it did not give you.`,
            "Weather by day:",
            ...weatherByDay,
            missing.length
                ? `Days still without equipment: ${missing.join(", ")}`
                : "Every listed day has its equipment.",
            state.equipmentConfirmed
                ? "The equipment list is confirmed."
                : `Equipment to bring so far: ${summarizeEquipments(state.equipmentByDay).join(", ") || "none"}. Once every listed day has its equipment, confirm the list with the 'prepareEquipment' quest.`,
        ].join("\n");
    },
    toolNames: [getEquipmentTool.name],
    recommendedQuestNames: ["prepareEquipment"],
};

// ---------------------------------------------------------------- quests

const setTimeline: Quest<WeatherReportState> = {
    name: "setTimeline",
    description: "Set the timeline: the first and last day to report",
    requiredQuestNames: [],
    suggestedHatNames: [], // weatherman, from recommendedQuestNames
    definitionOfDone: ["The range is set, with rangeFrom on or before rangeTo"],
    isDone: (state) => state.range !== null,
};

const gatherWeather: Quest<WeatherReportState> = {
    name: "gatherWeather",
    description: "Gather the weather report of every day of the timeline",
    requiredQuestNames: ["setTimeline"],
    suggestedHatNames: [], // weatherman, from recommendedQuestNames
    definitionOfDone: ["Every day in the range (both ends included) has an entry in reportByDay"],
    isDone: (state) => state.range !== null && missingDays(state).length === 0,
};

/** Only the logistic knows when the equipment list is complete: it marks that with CF_markQuestAsCompleted (setDone). */
const prepareEquipment: Quest<WeatherReportState> = {
    name: "prepareEquipment",
    description: "Prepare the equipment to bring over the timeline, and confirm the list is complete",
    requiredQuestNames: ["gatherWeather"],
    suggestedHatNames: [], // logistic, from recommendedQuestNames
    definitionOfDone: [
        "Every day in the range has an entry in equipmentByDay (only the logistic hat can fill it: switch to it first)",
        "equipmentByDay holds only equipment given by the tools, never items you made up",
        "Then confirm the list with CF_markQuestAsCompleted; any later change to equipmentByDay clears the confirmation",
    ],
    // equipmentConfirmed is the mark; it only counts once getEquipment has covered every day of the range
    isDone: (state) => state.equipmentConfirmed && state.range !== null && missingEquipmentDays(state).length === 0,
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
        equipmentByDay: {
            type: "object",
            description: "The equipment getEquipment gave for each day (YYYY-MM-DD). A day is missing until getEquipment is called for it.",
            additionalProperties: { type: "array", items: { type: "string" } },
        },
        equipmentConfirmed: {
            type: "boolean",
            description: "Whether the equipment list is confirmed as complete (the 'prepareEquipment' quest). Any change to equipmentByDay clears it.",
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
    .addHat(logistic)
    .addQuest(setTimeline)
    .addQuest(gatherWeather)
    .addQuest(prepareEquipment)
    .addStateSchema(weatherStateSchema);

export const weatherConfig: Config<WeatherReportState> = composer.build("weatherman", initialState);

