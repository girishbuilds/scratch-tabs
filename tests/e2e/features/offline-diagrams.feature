Feature: Diagrams without external sites

  Background:
    Given external sites are blocked

  Scenario: The Diagram Editor draws when external sites are blocked
    When I open the direct path "/diagram-editor"
    Then the Diagram Editor should show a drawn diagram
    And no external script should have been requested

  Scenario: The Markdown preview draws diagrams when external sites are blocked
    Given I am on the homepage
    When I click the icon for "New tab"
    And I type the following content into the active editor:
      """
      # Release steps

      Some notes about the release.

      ```mermaid
      flowchart TD
        A[Build] --> B[Ship]
      ```
      """
    Then the status bar should show language "Markdown"
    When I click the Smart View button
    Then the Markdown preview should show a drawn diagram
    And no external script should have been requested
