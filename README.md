# Goal
Create a calendar app with Javascript to control displaying the calendar years and the hover over effects. When I click on a date, have the "Day View" pane appear that shows the observations for that date using a circle graph of 24 hour slices. 

I would like it to appear like the screenshots I have in the mockups folder.

# Specifications
## General
* Have all HTML in a single HTML. Use vanilla CSS and put it into a single vanilla CSS file. Use vanilla Javascript and put it into a single well structured Javascript file. 
* For ease, embed the data directly in the Javascript. Each observation has a date and time of the form yyyy-mm-dd hh:mm:ss.
* Refactor as much as needed! We want this maintainable.
* Base API domain is https://api.inaturalist.org/v2/
* API documentation is located at https://api.inaturalist.org/v2/docs/

### Routes
* /observations
* /taxa/autocomplete

## Header
* On the first visit, ask for an iNaturalist username and a taxa, then save both in local storage and use them on later visits. The taxa starts as "Life".
* Options in the address fill in the username, taxa and year, for example `#username=yourname&taxa=life&year=2025`. The taxa can be a name or an id. They don't replace the saved username and taxa.
* Include an "Instructions" tab on the right edge that explains the calendar and these options.
* When first opening the site, show the year of the last observation date.
* Include a textbox where I can type an iNaturalist username. It is used in the `/observations` route.
* Don't show links at top for future years and don't show a link for years before the first observation retrieved.
* Don't show a selectbox for the year.
* The header container must use `overflow: visible` to allow the taxa autocomplete dropdown to display without clipping

### Autocomplete Textbox
* Include a textbox to type a taxa where it displays possible taxa. It uses the `/taxa/autocomplete` API endpoint where the `q` field is the value of the textbox.
* When you display the autocomplete options, show "preferred_common_name (name)" of the taxa in the input box i.e. Black-capped Chickadee (Poecile atricapillus)
* When the user selects a taxa, it should use the "id" of the taxa within the `/observations` route
* Wait 0.5 seconds between key inputs before making a `/taxa/autocomplete` request.

## Calendar View
* Use a green graph paper background, with the year, each month and the legend on white cards.
* Use 12 month cards in a responsive grid layout. Make it possible to show all the cards and the header in 750px of height. You will need to also scale down how the dates and their backgrounds are displayed.
* Have hover over effect on the calendar appear close to the date that we are hovering over.
* Each date should be color coded and include a legend.

## Day View
* The circle graph has 24 slices, one for each hour and shows the number of observations for that day for that hour. It has one ring.
* Starting at the bottom and going to the left on the circle, show 12am, 6am, 12pm, and 6pm on the graph.
* Important! When hovering over a hour slice in the circle graph, show the number of observations for that hour.
* Include a legend on the Day View
* Show total number of observations for that day in the center of the circle graph
* Show the number, in black, on each hour slice
* When clicking off the day view modal, close it.

## Data
* When loading the page, make a Javascript fetch to the iNaturalist API v2.
* Use the username and taxa that the person entered.
* While loading, please display a modal that says "Loading... please wait."
* Parameters for API
	* const fields = [`user_id=${username}`, `taxon_id=${taxaId}`, "order=desc", "order_by=id", "fields=id,observed_on_details,time_observed_at", "per_page=200"];
* Resulting data is of the form
	observed_on_details: {date: "2026-10-30", day: 30, hour: 10, month: 10, week: 44, year: 2026}, uuid: "b93dae0f-1d61-4645-8931-184592a97eff"
* Use the observed_on_details for the date/time within the display

# Notes
## Calendar view
Colors
* Same colors as the Day View, as a circle behind each date
* Text appears disabled, no circle: 0 observations
* Light: 1-4 observations
* Light-medium: 5-9 observations
* Medium: 10-19 observations
* Medium-dark: 20-29 observations
* Dark: 30+ observations

## Day View
Colors
* White background: 0 observations during hour
* Light: 1-4 observations
* Light-medium: 5-9 observations
* Medium: 10-19 observations
* Medium-dark: 20-29 observations
* Dark: 30+ observations

## Data
* iNaturalist API only returns up to 200 observations per request. For more, add `id_below` with the last id received.