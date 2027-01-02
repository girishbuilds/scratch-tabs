Feature: Editor without external sites

  Scenario: The editor opens and detects JSON when external sites are blocked
    Given external sites are blocked
    And I am on the homepage
    When I click the icon for "New tab"
    And I type the following content into the active editor:
      """
      {
        "hello": "world"
      }
      """
    Then the active editor content should be:
      """
      {
        "hello": "world"
      }
      """
    And no external script should have been requested
