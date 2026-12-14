Feature: CSV table layout
  As a user working with CSV
  I want columns sized to their content and popups that stay on screen
  So that I can see and filter my data in any window

  Background:
    Given I am on the homepage

  Scenario: Columns fit their content and keep their header buttons
    Given I click the icon for "New tab"
    When I type the following content into the active editor:
      """
      id,total,status
      1,129.50,shipped
      2,42.00,pending
      3,310.00,shipped
      """
    Then the status bar should show language "CSV / TSV"
    When I click the Smart View button
    Then every CSV column should be narrower than 300 pixels
    And every CSV column header button should be inside its column

  Scenario: The value filter popup stays inside a narrow window
    Given I resize the window to 900 by 600
    And I click the icon for "New tab"
    When I type the following content into the active editor:
      """
      id,customer,total,status
      1,Ada Park,129.50,shipped
      2,Ben Ortiz,42.00,pending
      3,Chen Wei,310.00,shipped
      """
    Then the status bar should show language "CSV / TSV"
    When I click the Smart View button
    And I open the value filter for the "status" column
    Then the value filter popup should be fully visible
