import { render } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { InputField } from "./InputField";

describe("Dropdown", () => {
  test("should match snapshot", () => {
    const { asFragment } = render(
      <div>
        <InputField value="" setValue={() => {}} />
      </div>,
    );
    expect(asFragment()).toMatchSnapshot();
  });
});
