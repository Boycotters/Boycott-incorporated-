import { describe, expect, test } from "bun:test";
import { isFeedTask } from "./task-types";
import { availableSurveys } from "./survey-rules";

describe("task feed types", () => {
  test("allows each of the 11 requested task types", () => {
    for (const t of ["article","url","screenshot","photo","voice","gps","image_recognition","quiz","timed_quiz","tracking","feedback"])
      expect(isFeedTask({ verification_type: t })).toBe(true);
  });
  test("keeps tap, timer, data and survey tasks out of the feed", () => {
    for (const t of ["instant","timer","data","survey","ai_survey",null])
      expect(isFeedTask({ verification_type: t })).toBe(false);
  });
});

describe("surveys answered once", () => {
  const bank = [{ id: "a", title: "Mobile money" }, { id: "b", title: "Transport" }];
  test("hides a survey answered by id", () => {
    expect(availableSurveys(bank, [{ survey_id: "a", survey_title: "x" }]).map(s => s.id)).toEqual(["b"]);
  });
  test("hides a survey with the same title even under a new id", () => {
    expect(availableSurveys(bank, [{ survey_id: "z", survey_title: " transport " }]).map(s => s.id)).toEqual(["a"]);
  });
});
