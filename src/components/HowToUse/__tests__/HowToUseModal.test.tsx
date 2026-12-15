import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { HowToUseModal } from "../HowToUseModal";
import { HOW_TO_TOPICS } from "../topics";
import { HamburgerMenu } from "../../Tab/HamburgerMenu";
import { useModalStore } from "../../../stores/modalStore";

const handleNewPopulatedTab = jest.fn().mockResolvedValue("tab-id");

jest.mock("../../../stores/rootStore", () => ({
  useRootStore: { getState: () => ({ handleNewPopulatedTab }) },
}));

const openModal = () => act(() => useModalStore.getState().openHowToUseModal());

describe("HowToUseModal", () => {
  beforeEach(() => {
    handleNewPopulatedTab.mockClear();
    useModalStore.setState({ isHowToUseModalOpen: false });
  });

  it("opens from the hamburger menu on the first topic", () => {
    render(
      <>
        <HamburgerMenu />
        <HowToUseModal />
      </>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "How to use" }));

    expect(screen.getByRole("dialog", { name: "How to use Scratch Tabs" })).toBeInTheDocument();
    expect(screen.getByTestId("how-to-topic-start")).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("how-to-topic-start")).toHaveFocus();
  });

  it.each(HOW_TO_TOPICS.map((topic) => [topic.id, topic] as const))("shows the %s topic", (id, topic) => {
    render(<HowToUseModal />);
    openModal();
    fireEvent.click(screen.getByTestId(`how-to-topic-${id}`));

    expect(within(screen.getByRole("article")).getByRole("heading", { level: 3 })).toHaveTextContent(topic.title);
    expect(screen.getByRole("article")).not.toHaveTextContent("**");
    if (topic.video) {
      expect(screen.getByTestId("how-to-video")).toHaveAttribute("src", topic.video.src);
    } else {
      expect(screen.queryByTestId("how-to-video")).not.toBeInTheDocument();
    }
  });

  it("keeps the steps when a video fails, and tries again on the next topic", () => {
    render(<HowToUseModal />);
    openModal();
    fireEvent.error(screen.getByTestId("how-to-video"));

    expect(screen.getByRole("status")).toHaveTextContent("needs an internet connection");
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("how-to-topic-json"));
    expect(screen.getByTestId("how-to-video")).toBeInTheDocument();
  });

  it("opens the sample tabs in order and closes", async () => {
    render(<HowToUseModal />);
    openModal();
    fireEvent.click(screen.getByTestId("how-to-topic-csv"));
    fireEvent.click(screen.getByTestId("how-to-try-it"));

    await waitFor(() => expect(handleNewPopulatedTab).toHaveBeenCalledTimes(2));
    expect(handleNewPopulatedTab.mock.calls.map(([tab]) => tab.title)).toEqual(["customers.csv", "orders.csv"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on Escape", () => {
    render(<HowToUseModal />);
    openModal();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
