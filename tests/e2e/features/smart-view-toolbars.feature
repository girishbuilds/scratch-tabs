Feature: Smart View toolbars in a narrow window
  As a user with a small window
  I want Smart View toolbar buttons to wrap
  So that none of them are cut off

  Background:
    Given I am on the homepage

  Scenario: JSON Smart View actions stay fully visible
    Given I resize the window to 1100 by 700
    When I click the icon for "New tab"
    And I type the following content into the active editor:
      """
      {"name": "narrow"}
      """
    Then the status bar language should be "JSON"
    When I click the Smart View button
    Then I should see the JSON Smart View
    And the control titled "Convert and export" should be fully visible
    And the control titled "Compare options" should be fully visible
    When I click the control titled "Convert and export"
    Then the control titled "Export for Documentation (Mask Sensitive Data)" should be fully visible
    When I click the control titled "Compare options"
    Then the text "With clipboard" should be fully visible

  Scenario: SVG Smart View actions stay fully visible
    Given I resize the window to 1100 by 700
    When I click the icon for "New tab"
    And I right-click the "Scratch 1" tab
    And I select "From Sample" from the context menu
    And I select "SVG" from the "From Sample" submenu
    Then the status bar language should be "SVG"
    When I click the Smart View button
    Then I should see the SVG Smart View
    And the control titled "Optimize SVG" should be fully visible
    And the control titled "Format SVG" should be fully visible
    And the control titled "Export as PNG" should be fully visible
