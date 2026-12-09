/// <reference types="node" />
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isFeedTask } from "./task-types";
import { availableSurveys } from "./survey-rules";

describe("task feed types", () => {
  test("allows each of the 11 requested task types", () => {
    for (const t of ["article","url","screenshot","photo","voice","gps","image_recognition","quiz","timed_quiz","tracking","feedback"])
      assert.equal(isFeedTask({ verification_type: t }), true);
  });
  test("keeps tap, timer, data and survey tasks out of the feed", () => {
    for (const t of ["instant","timer","data","survey","ai_survey",null])
      assert.equal(isFeedTask({ verification_type: t }), false);
  });
});

describe("surveys answered once", () => {
  const bank = [{ id: "a", title: "Mobile money" }, { id: "b", title: "Transport" }];
  test("hides a survey answered by id", () => {
    assert.deepEqual(availableSurveys(bank, [{ survey_id: "a", survey_title: "x" }]).map(s => s.id), ["b"]);
  });
  test("hides a survey with the same title even under a new id", () => {
    assert.deepEqual(availableSurveys(bank, [{ survey_id: "z", survey_title: " transport " }]).map(s => s.id), ["a"]);
  });
});
