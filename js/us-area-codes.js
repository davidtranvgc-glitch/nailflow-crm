// Hệ thống nhận diện Mã vùng Bắc Mỹ (NANP) -> Tiểu bang, Thành phố lớn & Múi giờ chuẩn cho Sale Cold Call Tiệm Nail Mỹ
(function () {
  const AREA_MAP = {
    // Alabama (CT)
    "205": ["AL", "Alabama (Birmingham)", "CT", "America/Chicago"],
    "251": ["AL", "Alabama (Mobile)", "CT", "America/Chicago"],
    "256": ["AL", "Alabama (Huntsville)", "CT", "America/Chicago"],
    "334": ["AL", "Alabama (Montgomery)", "CT", "America/Chicago"],
    "659": ["AL", "Alabama (Birmingham)", "CT", "America/Chicago"],
    "938": ["AL", "Alabama (Huntsville)", "CT", "America/Chicago"],

    // Alaska (AKT)
    "907": ["AK", "Alaska (Anchorage)", "AKT", "America/Anchorage"],

    // Arizona (MT - Phoenix)
    "480": ["AZ", "Arizona (Mesa / Scottsdale)", "MT", "America/Phoenix"],
    "520": ["AZ", "Arizona (Tucson)", "MT", "America/Phoenix"],
    "602": ["AZ", "Arizona (Phoenix)", "MT", "America/Phoenix"],
    "623": ["AZ", "Arizona (Glendale / Peoria)", "MT", "America/Phoenix"],
    "928": ["AZ", "Arizona (Flagstaff / Yuma)", "MT", "America/Phoenix"],

    // Arkansas (CT)
    "327": ["AR", "Arkansas (Southern)", "CT", "America/Chicago"],
    "479": ["AR", "Arkansas (Fayetteville / Fort Smith)", "CT", "America/Chicago"],
    "501": ["AR", "Arkansas (Little Rock)", "CT", "America/Chicago"],
    "870": ["AR", "Arkansas (Jonesboro)", "CT", "America/Chicago"],

    // California (PT) - Trọng điểm Tiệm Nail người Việt
    "209": ["CA", "California (Stockton / Modesto)", "PT", "America/Los_Angeles"],
    "213": ["CA", "California (Downtown Los Angeles)", "PT", "America/Los_Angeles"],
    "279": ["CA", "California (Sacramento)", "PT", "America/Los_Angeles"],
    "310": ["CA", "California (West LA / Santa Monica)", "PT", "America/Los_Angeles"],
    "323": ["CA", "California (Los Angeles)", "PT", "America/Los_Angeles"],
    "341": ["CA", "California (Oakland / East Bay)", "PT", "America/Los_Angeles"],
    "350": ["CA", "California (Stockton)", "PT", "America/Los_Angeles"],
    "369": ["CA", "California (North Bay)", "PT", "America/Los_Angeles"],
    "408": ["CA", "California (San Jose / Silicon Valley)", "PT", "America/Los_Angeles"],
    "415": ["CA", "California (San Francisco)", "PT", "America/Los_Angeles"],
    "424": ["CA", "California (West LA / Torrance)", "PT", "America/Los_Angeles"],
    "442": ["CA", "California (Oceanside / Palm Springs)", "PT", "America/Los_Angeles"],
    "510": ["CA", "California (Oakland / Fremont)", "PT", "America/Los_Angeles"],
    "530": ["CA", "California (Redding / Chico)", "PT", "America/Los_Angeles"],
    "559": ["CA", "California (Fresno)", "PT", "America/Los_Angeles"],
    "562": ["CA", "California (Long Beach / Cerritos)", "PT", "America/Los_Angeles"],
    "619": ["CA", "California (San Diego)", "PT", "America/Los_Angeles"],
    "626": ["CA", "California (Pasadena / San Gabriel Valley)", "PT", "America/Los_Angeles"],
    "628": ["CA", "California (San Francisco)", "PT", "America/Los_Angeles"],
    "650": ["CA", "California (San Mateo / Palo Alto)", "PT", "America/Los_Angeles"],
    "657": ["CA", "California (Orange County / Anaheim)", "PT", "America/Los_Angeles"],
    "661": ["CA", "California (Bakersfield / Santa Clarita)", "PT", "America/Los_Angeles"],
    "669": ["CA", "California (San Jose)", "PT", "America/Los_Angeles"],
    "707": ["CA", "California (Santa Rosa / Napa)", "PT", "America/Los_Angeles"],
    "714": ["CA", "California (Orange County / Little Saigon)", "PT", "America/Los_Angeles"],
    "747": ["CA", "California (San Fernando Valley)", "PT", "America/Los_Angeles"],
    "760": ["CA", "California (North San Diego / Escondido)", "PT", "America/Los_Angeles"],
    "805": ["CA", "California (Ventura / Santa Barbara)", "PT", "America/Los_Angeles"],
    "818": ["CA", "California (Burbank / Glendale)", "PT", "America/Los_Angeles"],
    "820": ["CA", "California (Ventura)", "PT", "America/Los_Angeles"],
    "831": ["CA", "California (Monterey / Salinas)", "PT", "America/Los_Angeles"],
    "840": ["CA", "California (San Bernardino / Inland Empire)", "PT", "America/Los_Angeles"],
    "858": ["CA", "California (San Diego North / La Jolla)", "PT", "America/Los_Angeles"],
    "909": ["CA", "California (San Bernardino / Ontario)", "PT", "America/Los_Angeles"],
    "916": ["CA", "California (Sacramento / Elk Grove)", "PT", "America/Los_Angeles"],
    "925": ["CA", "California (Concord / Walnut Creek)", "PT", "America/Los_Angeles"],
    "949": ["CA", "California (Irvine / South OC)", "PT", "America/Los_Angeles"],
    "951": ["CA", "California (Riverside / Corona)", "PT", "America/Los_Angeles"],

    // Colorado (MT)
    "303": ["CO", "Colorado (Denver)", "MT", "America/Denver"],
    "719": ["CO", "Colorado (Colorado Springs)", "MT", "America/Denver"],
    "720": ["CO", "Colorado (Denver Metro / Aurora)", "MT", "America/Denver"],
    "970": ["CO", "Colorado (Fort Collins / Grand Junction)", "MT", "America/Denver"],
    "983": ["CO", "Colorado (Denver)", "MT", "America/Denver"],

    // Connecticut (ET)
    "203": ["CT", "Connecticut (New Haven / Bridgeport)", "ET", "America/New_York"],
    "475": ["CT", "Connecticut (New Haven)", "ET", "America/New_York"],
    "860": ["CT", "Connecticut (Hartford)", "ET", "America/New_York"],
    "959": ["CT", "Connecticut (Hartford)", "ET", "America/New_York"],

    // Delaware & Washington DC (ET)
    "302": ["DE", "Delaware (Wilmington / Dover)", "ET", "America/New_York"],
    "202": ["DC", "Washington, D.C.", "ET", "America/New_York"],
    "771": ["DC", "Washington, D.C.", "ET", "America/New_York"],

    // Florida (ET / CT)
    "239": ["FL", "Florida (Fort Myers / Naples)", "ET", "America/New_York"],
    "305": ["FL", "Florida (Miami)", "ET", "America/New_York"],
    "321": ["FL", "Florida (Orlando / Space Coast)", "ET", "America/New_York"],
    "324": ["FL", "Florida (Jacksonville)", "ET", "America/New_York"],
    "352": ["FL", "Florida (Gainesville / Ocala)", "ET", "America/New_York"],
    "386": ["FL", "Florida (Daytona Beach)", "ET", "America/New_York"],
    "407": ["FL", "Florida (Orlando)", "ET", "America/New_York"],
    "448": ["FL", "Florida (Tallahassee / Panhandle)", "CT", "America/Chicago"],
    "561": ["FL", "Florida (West Palm Beach / Boca Raton)", "ET", "America/New_York"],
    "645": ["FL", "Florida (Miami)", "ET", "America/New_York"],
    "656": ["FL", "Florida (Tampa)", "ET", "America/New_York"],
    "689": ["FL", "Florida (Orlando Metro)", "ET", "America/New_York"],
    "727": ["FL", "Florida (St. Petersburg / Clearwater)", "ET", "America/New_York"],
    "754": ["FL", "Florida (Fort Lauderdale)", "ET", "America/New_York"],
    "772": ["FL", "Florida (Port St. Lucie / Vero Beach)", "ET", "America/New_York"],
    "786": ["FL", "Florida (Miami-Dade)", "ET", "America/New_York"],
    "813": ["FL", "Florida (Tampa)", "ET", "America/New_York"],
    "850": ["FL", "Florida (Pensacola / Tallahassee)", "CT", "America/Chicago"],
    "863": ["FL", "Florida (Lakeland / Winter Haven)", "ET", "America/New_York"],
    "904": ["FL", "Florida (Jacksonville)", "ET", "America/New_York"],
    "941": ["FL", "Florida (Sarasota / Bradenton)", "ET", "America/New_York"],
    "954": ["FL", "Florida (Fort Lauderdale / Broward)", "ET", "America/New_York"],

    // Georgia (ET)
    "229": ["GA", "Georgia (Albany / Valdosta)", "ET", "America/New_York"],
    "404": ["GA", "Georgia (Atlanta)", "ET", "America/New_York"],
    "470": ["GA", "Georgia (Atlanta Metro / Duluth)", "ET", "America/New_York"],
    "478": ["GA", "Georgia (Macon / Warner Robins)", "ET", "America/New_York"],
    "678": ["GA", "Georgia (Atlanta / Gwinnett)", "ET", "America/New_York"],
    "706": ["GA", "Georgia (Augusta / Columbus)", "ET", "America/New_York"],
    "762": ["GA", "Georgia (Augusta / Athens)", "ET", "America/New_York"],
    "770": ["GA", "Georgia (Marietta /Atlanta Suburbs)", "ET", "America/New_York"],
    "912": ["GA", "Georgia (Savannah)", "ET", "America/New_York"],
    "943": ["GA", "Georgia (Atlanta)", "ET", "America/New_York"],

    // Hawaii (HT)
    "808": ["HI", "Hawaii (Honolulu)", "HT", "Pacific/Honolulu"],

    // Idaho (MT / PT)
    "208": ["ID", "Idaho (Boise)", "MT", "America/Boise"],
    "986": ["ID", "Idaho (Boise)", "MT", "America/Boise"],

    // Illinois (CT)
    "217": ["IL", "Illinois (Springfield / Champaign)", "CT", "America/Chicago"],
    "224": ["IL", "Illinois (North Chicago Suburbs)", "CT", "America/Chicago"],
    "309": ["IL", "Illinois (Peoria / Bloomington)", "CT", "America/Chicago"],
    "312": ["IL", "Illinois (Downtown Chicago)", "CT", "America/Chicago"],
    "331": ["IL", "Illinois (Aurora / Naperville)", "CT", "America/Chicago"],
    "447": ["IL", "Illinois (Springfield)", "CT", "America/Chicago"],
    "464": ["IL", "Illinois (Chicago Suburbs)", "CT", "America/Chicago"],
    "618": ["IL", "Illinois (Southern / Belleville)", "CT", "America/Chicago"],
    "630": ["IL", "Illinois (Western Chicago Suburbs)", "CT", "America/Chicago"],
    "708": ["IL", "Illinois (South/West Chicago Suburbs)", "CT", "America/Chicago"],
    "730": ["IL", "Illinois (Southern)", "CT", "America/Chicago"],
    "773": ["IL", "Illinois (Chicago)", "CT", "America/Chicago"],
    "779": ["IL", "Illinois (Rockford / Joliet)", "CT", "America/Chicago"],
    "815": ["IL", "Illinois (Rockford / Joliet)", "CT", "America/Chicago"],
    "847": ["IL", "Illinois (Evanston / Schaumburg)", "CT", "America/Chicago"],
    "861": ["IL", "Illinois (Peoria)", "CT", "America/Chicago"],
    "872": ["IL", "Illinois (Chicago)", "CT", "America/Chicago"],

    // Indiana (ET / CT)
    "219": ["IN", "Indiana (Gary / Hammond)", "CT", "America/Chicago"],
    "260": ["IN", "Indiana (Fort Wayne)", "ET", "America/Indiana/Indianapolis"],
    "317": ["IN", "Indiana (Indianapolis)", "ET", "America/Indiana/Indianapolis"],
    "463": ["IN", "Indiana (Indianapolis)", "ET", "America/Indiana/Indianapolis"],
    "574": ["IN", "Indiana (South Bend)", "ET", "America/Indiana/Indianapolis"],
    "765": ["IN", "Indiana (Lafayette / Muncie)", "ET", "America/Indiana/Indianapolis"],
    "812": ["IN", "Indiana (Evansville / Bloomington)", "ET", "America/Indiana/Indianapolis"],
    "930": ["IN", "Indiana (Southern)", "ET", "America/Indiana/Indianapolis"],

    // Iowa (CT)
    "319": ["IA", "Iowa (Cedar Rapids / Waterloo)", "CT", "America/Chicago"],
    "515": ["IA", "Iowa (Des Moines)", "CT", "America/Chicago"],
    "563": ["IA", "Iowa (Davenport / Dubuque)", "CT", "America/Chicago"],
    "641": ["IA", "Iowa (Mason City)", "CT", "America/Chicago"],
    "712": ["IA", "Iowa (Sioux City / Council Bluffs)", "CT", "America/Chicago"],

    // Kansas (CT)
    "316": ["KS", "Kansas (Wichita)", "CT", "America/Chicago"],
    "620": ["KS", "Kansas (Southern)", "CT", "America/Chicago"],
    "785": ["KS", "Kansas (Topeka / Lawrence)", "CT", "America/Chicago"],
    "913": ["KS", "Kansas (Overland Park / Kansas City)", "CT", "America/Chicago"],

    // Kentucky (ET / CT)
    "270": ["KY", "Kentucky (Bowling Green / Owensboro)", "CT", "America/Chicago"],
    "364": ["KY", "Kentucky (Western)", "CT", "America/Chicago"],
    "502": ["KY", "Kentucky (Louisville)", "ET", "America/New_York"],
    "606": ["KY", "Kentucky (Eastern)", "ET", "America/New_York"],
    "859": ["KY", "Kentucky (Lexington / Covington)", "ET", "America/New_York"],

    // Louisiana (CT)
    "225": ["LA", "Louisiana (Baton Rouge)", "CT", "America/Chicago"],
    "318": ["LA", "Louisiana (Shreveport / Monroe)", "CT", "America/Chicago"],
    "337": ["LA", "Louisiana (Lafayette / Lake Charles)", "CT", "America/Chicago"],
    "504": ["LA", "Louisiana (New Orleans)", "CT", "America/Chicago"],
    "985": ["LA", "Louisiana (Houma / Slidell)", "CT", "America/Chicago"],

    // Maine (ET)
    "207": ["ME", "Maine (Portland / Bangor)", "ET", "America/New_York"],

    // Maryland (ET)
    "227": ["MD", "Maryland (Suburban DC)", "ET", "America/New_York"],
    "240": ["MD", "Maryland (Silver Spring / Rockville)", "ET", "America/New_York"],
    "301": ["MD", "Maryland (Bethesda / Frederick)", "ET", "America/New_York"],
    "410": ["MD", "Maryland (Baltimore / Annapolis)", "ET", "America/New_York"],
    "443": ["MD", "Maryland (Baltimore Metro)", "ET", "America/New_York"],
    "667": ["MD", "Maryland (Baltimore)", "ET", "America/New_York"],

    // Massachusetts (ET)
    "339": ["MA", "Massachusetts (Boston Suburbs)", "ET", "America/New_York"],
    "351": ["MA", "Massachusetts (Northeast)", "ET", "America/New_York"],
    "413": ["MA", "Massachusetts (Springfield)", "ET", "America/New_York"],
    "508": ["MA", "Massachusetts (Worcester / Cape Cod)", "ET", "America/New_York"],
    "617": ["MA", "Massachusetts (Boston / Dorchester)", "ET", "America/New_York"],
    "774": ["MA", "Massachusetts (Worcester)", "ET", "America/New_York"],
    "781": ["MA", "Massachusetts (Boston Suburbs / Lynn)", "ET", "America/New_York"],
    "857": ["MA", "Massachusetts (Boston / Cambridge)", "ET", "America/New_York"],
    "978": ["MA", "Massachusetts (Lowell / Lawrence)", "ET", "America/New_York"],

    // Michigan (ET)
    "231": ["MI", "Michigan (Muskegon / Traverse City)", "ET", "America/Detroit"],
    "248": ["MI", "Michigan (Troy / Oakland County)", "ET", "America/Detroit"],
    "269": ["MI", "Michigan (Kalamazoo / Battle Creek)", "ET", "America/Detroit"],
    "313": ["MI", "Michigan (Detroit)", "ET", "America/Detroit"],
    "517": ["MI", "Michigan (Lansing)", "ET", "America/Detroit"],
    "586": ["MI", "Michigan (Warren / Macomb)", "ET", "America/Detroit"],
    "616": ["MI", "Michigan (Grand Rapids)", "ET", "America/Detroit"],
    "679": ["MI", "Michigan (Detroit)", "ET", "America/Detroit"],
    "734": ["MI", "Michigan (Ann Arbor / Livonia)", "ET", "America/Detroit"],
    "810": ["MI", "Michigan (Flint / Port Huron)", "ET", "America/Detroit"],
    "906": ["MI", "Michigan (Upper Peninsula)", "ET", "America/Detroit"],
    "947": ["MI", "Michigan (Oakland County)", "ET", "America/Detroit"],
    "989": ["MI", "Michigan (Saginaw / Midland)", "ET", "America/Detroit"],

    // Minnesota (CT)
    "218": ["MN", "Minnesota (Duluth)", "CT", "America/Chicago"],
    "320": ["MN", "Minnesota (St. Cloud)", "CT", "America/Chicago"],
    "507": ["MN", "Minnesota (Rochester / Mankato)", "CT", "America/Chicago"],
    "612": ["MN", "Minnesota (Minneapolis)", "CT", "America/Chicago"],
    "651": ["MN", "Minnesota (St. Paul)", "CT", "America/Chicago"],
    "763": ["MN", "Minnesota (Minneapolis Northwest)", "CT", "America/Chicago"],
    "924": ["MN", "Minnesota (Rochester)", "CT", "America/Chicago"],
    "952": ["MN", "Minnesota (Bloomington / Eden Prairie)", "CT", "America/Chicago"],

    // Mississippi (CT)
    "228": ["MS", "Mississippi (Biloxi / Gulfport)", "CT", "America/Chicago"],
    "601": ["MS", "Mississippi (Jackson / Hattiesburg)", "CT", "America/Chicago"],
    "662": ["MS", "Mississippi (Tupelo / Southaven)", "CT", "America/Chicago"],
    "769": ["MS", "Mississippi (Jackson Metro)", "CT", "America/Chicago"],

    // Missouri (CT)
    "235": ["MO", "Missouri (Eastern)", "CT", "America/Chicago"],
    "314": ["MO", "Missouri (St. Louis)", "CT", "America/Chicago"],
    "417": ["MO", "Missouri (Springfield / Joplin)", "CT", "America/Chicago"],
    "557": ["MO", "Missouri (St. Louis)", "CT", "America/Chicago"],
    "573": ["MO", "Missouri (Columbia / Jefferson City)", "CT", "America/Chicago"],
    "636": ["MO", "Missouri (St. Charles / West St. Louis)", "CT", "America/Chicago"],
    "660": ["MO", "Missouri (Northern)", "CT", "America/Chicago"],
    "816": ["MO", "Missouri (Kansas City)", "CT", "America/Chicago"],
    "975": ["MO", "Missouri (Kansas City)", "CT", "America/Chicago"],

    // Montana (MT)
    "406": ["MT", "Montana (Billings / Missoula)", "MT", "America/Denver"],

    // Nebraska (CT)
    "308": ["NE", "Nebraska (Grand Island / Kearney)", "CT", "America/Chicago"],
    "402": ["NE", "Nebraska (Omaha / Lincoln)", "CT", "America/Chicago"],
    "531": ["NE", "Nebraska (Omaha / Lincoln)", "CT", "America/Chicago"],

    // Nevada (PT)
    "702": ["NV", "Nevada (Las Vegas)", "PT", "America/Los_Angeles"],
    "725": ["NV", "Nevada (Las Vegas / Henderson)", "PT", "America/Los_Angeles"],
    "775": ["NV", "Nevada (Reno / Carson City)", "PT", "America/Los_Angeles"],

    // New Hampshire (ET)
    "603": ["NH", "New Hampshire (Manchester / Nashua)", "ET", "America/New_York"],

    // New Jersey (ET)
    "201": ["NJ", "New Jersey (Jersey City / Bergen)", "ET", "America/New_York"],
    "551": ["NJ", "New Jersey (Jersey City / Hoboken)", "ET", "America/New_York"],
    "609": ["NJ", "New Jersey (Trenton / Atlantic City)", "ET", "America/New_York"],
    "640": ["NJ", "New Jersey (Central / South)", "ET", "America/New_York"],
    "732": ["NJ", "New Jersey (Edison / New Brunswick)", "ET", "America/New_York"],
    "848": ["NJ", "New Jersey (Central / Toms River)", "ET", "America/New_York"],
    "856": ["NJ", "New Jersey (Cherry Hill / Camden)", "ET", "America/New_York"],
    "862": ["NJ", "New Jersey (Newark / Paterson)", "ET", "America/New_York"],
    "908": ["NJ", "New Jersey (Elizabeth / Union)", "ET", "America/New_York"],
    "973": ["NJ", "New Jersey (Newark / Clifton)", "ET", "America/New_York"],

    // New Mexico (MT)
    "505": ["NM", "New Mexico (Albuquerque / Santa Fe)", "MT", "America/Denver"],
    "575": ["NM", "New Mexico (Las Cruces / Roswell)", "MT", "America/Denver"],

    // New York (ET)
    "212": ["NY", "New York (Manhattan)", "ET", "America/New_York"],
    "315": ["NY", "New York (Syracuse / Utica)", "ET", "America/New_York"],
    "329": ["NY", "New York (Hudson Valley)", "ET", "America/New_York"],
    "332": ["NY", "New York (Manhattan)", "ET", "America/New_York"],
    "347": ["NY", "New York (Brooklyn / Queens / Bronx)", "ET", "America/New_York"],
    "363": ["NY", "New York (Long Island)", "ET", "America/New_York"],
    "516": ["NY", "New York (Nassau / Long Island)", "ET", "America/New_York"],
    "518": ["NY", "New York (Albany / Schenectady)", "ET", "America/New_York"],
    "585": ["NY", "New York (Rochester)", "ET", "America/New_York"],
    "607": ["NY", "New York (Binghamton / Ithaca)", "ET", "America/New_York"],
    "624": ["NY", "New York (Buffalo)", "ET", "America/New_York"],
    "631": ["NY", "New York (Suffolk / Long Island)", "ET", "America/New_York"],
    "646": ["NY", "New York (Manhattan / NYC)", "ET", "America/New_York"],
    "680": ["NY", "New York (Syracuse)", "ET", "America/New_York"],
    "716": ["NY", "New York (Buffalo / Niagara Falls)", "ET", "America/New_York"],
    "718": ["NY", "New York (Queens / Brooklyn / Bronx)", "ET", "America/New_York"],
    "838": ["NY", "New York (Albany)", "ET", "America/New_York"],
    "845": ["NY", "New York (Poughkeepsie / Hudson Valley)", "ET", "America/New_York"],
    "914": ["NY", "New York (Westchester / Yonkers)", "ET", "America/New_York"],
    "917": ["NY", "New York (New York City)", "ET", "America/New_York"],
    "929": ["NY", "New York (Queens / Brooklyn)", "ET", "America/New_York"],
    "934": ["NY", "New York (Suffolk County)", "ET", "America/New_York"],

    // North Carolina (ET)
    "252": ["NC", "North Carolina (Greenville / Rocky Mount)", "ET", "America/New_York"],
    "336": ["NC", "North Carolina (Greensboro / Winston-Salem)", "ET", "America/New_York"],
    "472": ["NC", "North Carolina (Fayetteville)", "ET", "America/New_York"],
    "704": ["NC", "North Carolina (Charlotte)", "ET", "America/New_York"],
    "743": ["NC", "North Carolina (Greensboro)", "ET", "America/New_York"],
    "828": ["NC", "North Carolina (Asheville / Hickory)", "ET", "America/New_York"],
    "910": ["NC", "North Carolina (Fayetteville / Wilmington)", "ET", "America/New_York"],
    "919": ["NC", "North Carolina (Raleigh / Durham / Cary)", "ET", "America/New_York"],
    "980": ["NC", "North Carolina (Charlotte Metro)", "ET", "America/New_York"],
    "984": ["NC", "North Carolina (Raleigh / Research Triangle)", "ET", "America/New_York"],

    // North Dakota (CT)
    "701": ["ND", "North Dakota (Fargo / Bismarck)", "CT", "America/Chicago"],

    // Ohio (ET)
    "216": ["OH", "Ohio (Cleveland)", "ET", "America/New_York"],
    "220": ["OH", "Ohio (Central / Newark)", "ET", "America/New_York"],
    "234": ["OH", "Ohio (Akron / Canton / Youngstown)", "ET", "America/New_York"],
    "283": ["OH", "Ohio (Cincinnati)", "ET", "America/New_York"],
    "326": ["OH", "Ohio (Dayton)", "ET", "America/New_York"],
    "330": ["OH", "Ohio (Akron / Canton)", "ET", "America/New_York"],
    "380": ["OH", "Ohio (Columbus)", "ET", "America/New_York"],
    "419": ["OH", "Ohio (Toledo / Mansfield)", "ET", "America/New_York"],
    "436": ["OH", "Ohio (Northeast)", "ET", "America/New_York"],
    "440": ["OH", "Ohio (Cleveland Suburbs / Parma)", "ET", "America/New_York"],
    "513": ["OH", "Ohio (Cincinnati)", "ET", "America/New_York"],
    "567": ["OH", "Ohio (Toledo)", "ET", "America/New_York"],
    "614": ["OH", "Ohio (Columbus)", "ET", "America/New_York"],
    "740": ["OH", "Ohio (Lancaster / Zanesville)", "ET", "America/New_York"],
    "937": ["OH", "Ohio (Dayton / Springfield)", "ET", "America/New_York"],

    // Oklahoma (CT)
    "405": ["OK", "Oklahoma (Oklahoma City)", "CT", "America/Chicago"],
    "539": ["OK", "Oklahoma (Tulsa)", "CT", "America/Chicago"],
    "572": ["OK", "Oklahoma (Oklahoma City)", "CT", "America/Chicago"],
    "580": ["OK", "Oklahoma (Lawton / Enid)", "CT", "America/Chicago"],
    "918": ["OK", "Oklahoma (Tulsa)", "CT", "America/Chicago"],

    // Oregon (PT)
    "458": ["OR", "Oregon (Eugene / Bend)", "PT", "America/Los_Angeles"],
    "503": ["OR", "Oregon (Portland / Salem)", "PT", "America/Los_Angeles"],
    "541": ["OR", "Oregon (Eugene / Medford)", "PT", "America/Los_Angeles"],
    "971": ["OR", "Oregon (Portland / Beaverton)", "PT", "America/Los_Angeles"],

    // Pennsylvania (ET)
    "215": ["PA", "Pennsylvania (Philadelphia)", "ET", "America/New_York"],
    "223": ["PA", "Pennsylvania (Lancaster / Harrisburg)", "ET", "America/New_York"],
    "267": ["PA", "Pennsylvania (Philadelphia Metro)", "ET", "America/New_York"],
    "272": ["PA", "Pennsylvania (Scranton / Wilkes-Barre)", "ET", "America/New_York"],
    "412": ["PA", "Pennsylvania (Pittsburgh)", "ET", "America/New_York"],
    "445": ["PA", "Pennsylvania (Philadelphia)", "ET", "America/New_York"],
    "484": ["PA", "Pennsylvania (Allentown / Reading / Chester)", "ET", "America/New_York"],
    "570": ["PA", "Pennsylvania (Scranton / Williamsport)", "ET", "America/New_York"],
    "582": ["PA", "Pennsylvania (Erie)", "ET", "America/New_York"],
    "610": ["PA", "Pennsylvania (Allentown / Upper Darby)", "ET", "America/New_York"],
    "717": ["PA", "Pennsylvania (Harrisburg / Lancaster / York)", "ET", "America/New_York"],
    "724": ["PA", "Pennsylvania (Western / Greensburg)", "ET", "America/New_York"],
    "814": ["PA", "Pennsylvania (Erie / Altoona / State College)", "ET", "America/New_York"],
    "835": ["PA", "Pennsylvania (Eastern / Allentown)", "ET", "America/New_York"],
    "878": ["PA", "Pennsylvania (Pittsburgh)", "ET", "America/New_York"],

    // Rhode Island (ET)
    "401": ["RI", "Rhode Island (Providence)", "ET", "America/New_York"],

    // South Carolina (ET)
    "803": ["SC", "South Carolina (Columbia / Rock Hill)", "ET", "America/New_York"],
    "839": ["SC", "South Carolina (Columbia)", "ET", "America/New_York"],
    "843": ["SC", "South Carolina (Charleston / Myrtle Beach)", "ET", "America/New_York"],
    "854": ["SC", "South Carolina (Charleston)", "ET", "America/New_York"],
    "864": ["SC", "South Carolina (Greenville / Spartanburg)", "ET", "America/New_York"],

    // South Dakota (CT)
    "605": ["SD", "South Dakota (Sioux Falls / Rapid City)", "CT", "America/Chicago"],

    // Tennessee (CT / ET)
    "423": ["TN", "Tennessee (Chattanooga / Johnson City)", "ET", "America/New_York"],
    "615": ["TN", "Tennessee (Nashville / Murfreesboro)", "CT", "America/Chicago"],
    "629": ["TN", "Tennessee (Nashville)", "CT", "America/Chicago"],
    "731": ["TN", "Tennessee (Jackson)", "CT", "America/Chicago"],
    "865": ["TN", "Tennessee (Knoxville)", "ET", "America/New_York"],
    "901": ["TN", "Tennessee (Memphis)", "CT", "America/Chicago"],
    "931": ["TN", "Tennessee (Clarksville)", "CT", "America/Chicago"],

    // Texas (CT / MT) - Trọng điểm Tiệm Nail người Việt
    "210": ["TX", "Texas (San Antonio)", "CT", "America/Chicago"],
    "214": ["TX", "Texas (Dallas)", "CT", "America/Chicago"],
    "254": ["TX", "Texas (Waco / Killeen)", "CT", "America/Chicago"],
    "281": ["TX", "Texas (Houston Suburbs / Sugar Land)", "CT", "America/Chicago"],
    "325": ["TX", "Texas (Abilene / San Angelo)", "CT", "America/Chicago"],
    "346": ["TX", "Texas (Houston Metro)", "CT", "America/Chicago"],
    "361": ["TX", "Texas (Corpus Christi)", "CT", "America/Chicago"],
    "409": ["TX", "Texas (Beaumont / Galveston)", "CT", "America/Chicago"],
    "430": ["TX", "Texas (Northeast / Tyler)", "CT", "America/Chicago"],
    "432": ["TX", "Texas (Midland / Odessa)", "CT", "America/Chicago"],
    "469": ["TX", "Texas (Dallas / Garland / Plano)", "CT", "America/Chicago"],
    "512": ["TX", "Texas (Austin)", "CT", "America/Chicago"],
    "682": ["TX", "Texas (Fort Worth / Arlington)", "CT", "America/Chicago"],
    "713": ["TX", "Texas (Houston / Bellaire)", "CT", "America/Chicago"],
    "726": ["TX", "Texas (San Antonio)", "CT", "America/Chicago"],
    "737": ["TX", "Texas (Austin Metro)", "CT", "America/Chicago"],
    "806": ["TX", "Texas (Lubbock / Amarillo)", "CT", "America/Chicago"],
    "817": ["TX", "Texas (Fort Worth / Arlington)", "CT", "America/Chicago"],
    "830": ["TX", "Texas (New Braunfels / Fredericksburg)", "CT", "America/Chicago"],
    "832": ["TX", "Texas (Houston)", "CT", "America/Chicago"],
    "903": ["TX", "Texas (Tyler / Longview)", "CT", "America/Chicago"],
    "915": ["TX", "Texas (El Paso)", "MT", "America/Denver"],
    "936": ["TX", "Texas (Conroe / Huntsville)", "CT", "America/Chicago"],
    "940": ["TX", "Texas (Denton / Wichita Falls)", "CT", "America/Chicago"],
    "945": ["TX", "Texas (Dallas-Fort Worth)", "CT", "America/Chicago"],
    "956": ["TX", "Texas (Laredo / McAllen / Brownsville)", "CT", "America/Chicago"],
    "972": ["TX", "Texas (Dallas / Irving / Richardson)", "CT", "America/Chicago"],
    "979": ["TX", "Texas (Bryan / College Station)", "CT", "America/Chicago"],

    // Utah (MT)
    "385": ["UT", "Utah (Salt Lake City / Provo)", "MT", "America/Denver"],
    "435": ["UT", "Utah (St. George / Logan)", "MT", "America/Denver"],
    "801": ["UT", "Utah (Salt Lake City / Ogden)", "MT", "America/Denver"],

    // Vermont (ET)
    "802": ["VT", "Vermont (Burlington)", "ET", "America/New_York"],

    // Virginia (ET)
    "276": ["VA", "Virginia (Southwest / Bristol)", "ET", "America/New_York"],
    "434": ["VA", "Virginia (Charlottesville / Lynchburg)", "ET", "America/New_York"],
    "540": ["VA", "Virginia (Roanoke / Fredericksburg)", "ET", "America/New_York"],
    "571": ["VA", "Virginia (Northern VA / Falls Church)", "ET", "America/New_York"],
    "703": ["VA", "Virginia (Arlington / Fairfax / Eden Center)", "ET", "America/New_York"],
    "757": ["VA", "Virginia (Virginia Beach / Norfolk)", "ET", "America/New_York"],
    "804": ["VA", "Virginia (Richmond)", "ET", "America/New_York"],
    "826": ["VA", "Virginia (Fredericksburg)", "ET", "America/New_York"],
    "948": ["VA", "Virginia (Virginia Beach)", "ET", "America/New_York"],

    // Washington (PT)
    "206": ["WA", "Washington (Seattle)", "PT", "America/Los_Angeles"],
    "253": ["WA", "Washington (Tacoma / Federal Way)", "PT", "America/Los_Angeles"],
    "360": ["WA", "Washington (Olympia / Vancouver)", "PT", "America/Los_Angeles"],
    "425": ["WA", "Washington (Bellevue / Everett / Renton)", "PT", "America/Los_Angeles"],
    "509": ["WA", "Washington (Spokane / Yakima)", "PT", "America/Los_Angeles"],
    "564": ["WA", "Washington (Western WA)", "PT", "America/Los_Angeles"],

    // West Virginia (ET)
    "304": ["WV", "West Virginia (Charleston / Morgantown)", "ET", "America/New_York"],
    "681": ["WV", "West Virginia (Statewide)", "ET", "America/New_York"],

    // Wisconsin (CT)
    "262": ["WI", "Wisconsin (Kenosha / Waukesha)", "CT", "America/Chicago"],
    "274": ["WI", "Wisconsin (Green Bay)", "CT", "America/Chicago"],
    "353": ["WI", "Wisconsin (Madison)", "CT", "America/Chicago"],
    "414": ["WI", "Wisconsin (Milwaukee)", "CT", "America/Chicago"],
    "534": ["WI", "Wisconsin (Eau Claire)", "CT", "America/Chicago"],
    "608": ["WI", "Wisconsin (Madison / La Crosse)", "CT", "America/Chicago"],
    "715": ["WI", "Wisconsin (Eau Claire / Wausau)", "CT", "America/Chicago"],
    "920": ["WI", "Wisconsin (Green Bay / Appleton)", "CT", "America/Chicago"],

    // Wyoming (MT)
    "307": ["WY", "Wyoming (Cheyenne / Casper)", "MT", "America/Denver"],

    // Puerto Rico & US Territories / Toll-free / Canada NANP in dataset
    "787": ["PR", "Puerto Rico (San Juan)", "AT", "America/Puerto_Rico"],
    "939": ["PR", "Puerto Rico", "AT", "America/Puerto_Rico"],
    "800": ["US", "Toll-Free (Tổng đài Mỹ 800)", "ET", "America/New_York"],
    "833": ["US", "Toll-Free (Tổng đài Mỹ 833)", "ET", "America/New_York"],
    "844": ["US", "Toll-Free (Tổng đài Mỹ 844)", "ET", "America/New_York"],
    "855": ["US", "Toll-Free (Tổng đài Mỹ 855)", "ET", "America/New_York"],
    "866": ["US", "Toll-Free (Tổng đài Mỹ 866)", "ET", "America/New_York"],
    "877": ["US", "Toll-Free (Tổng đài Mỹ 877)", "ET", "America/New_York"],
    "888": ["US", "Toll-Free (Tổng đài Mỹ 888)", "ET", "America/New_York"],

    // Canada NANP (phòng trường hợp danh sách Bắc Mỹ có lẫn tiệm Nail Canada)
    "226": ["ON-CA", "Canada - Ontario (London / Windsor)", "ET", "America/Toronto"],
    "403": ["AB-CA", "Canada - Alberta (Calgary)", "MT", "America/Edmonton"],
    "416": ["ON-CA", "Canada - Ontario (Toronto)", "ET", "America/Toronto"],
    "604": ["BC-CA", "Canada - British Columbia (Vancouver)", "PT", "America/Vancouver"],
    "613": ["ON-CA", "Canada - Ontario (Ottawa)", "ET", "America/Toronto"],
    "647": ["ON-CA", "Canada - Ontario (Toronto Metro)", "ET", "America/Toronto"],
    "705": ["ON-CA", "Canada - Ontario (Sudbury / Barrie)", "ET", "America/Toronto"],
    "709": ["NL-CA", "Canada - Newfoundland", "NT", "America/St_Johns"],
    "778": ["BC-CA", "Canada - British Columbia (Vancouver)", "PT", "America/Vancouver"],
    "780": ["AB-CA", "Canada - Alberta (Edmonton)", "MT", "America/Edmonton"],
    "905": ["ON-CA", "Canada - Ontario (Mississauga / GTA)", "ET", "America/Toronto"]
  };

  const TZ_LABELS = {
    "ET": "Bờ Đông (ET)",
    "CT": "Miền Trung (CT)",
    "MT": "Miền Núi (MT)",
    "PT": "Bờ Tây - Cali (PT)",
    "AKT": "Alaska (AKT)",
    "HT": "Hawaii (HT)",
    "AT": "Puerto Rico (AT)",
    "NT": "Newfoundland"
  };

  function normalizeUSPhone(raw) {
    if (raw === null || raw === undefined) return "";
    let digits = String(raw).replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) {
      digits = digits.slice(1);
    }
    return digits;
  }

  function formatUSPhone(phone10) {
    const d = normalizeUSPhone(phone10);
    if (d.length === 10) {
      return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    }
    return String(phone10 || "");
  }

  function lookupAreaInfo(phone10) {
    const d = normalizeUSPhone(phone10);
    const code = d.slice(0, 3);
    if (code.length === 3 && AREA_MAP[code]) {
      const [stateCode, regionName, tzShort, ianaTz] = AREA_MAP[code];
      return {
        areaCode: code,
        stateCode,
        regionName,
        tzShort,
        tzLabel: TZ_LABELS[tzShort] || tzShort,
        ianaTz,
        isKnown: true
      };
    }
    return {
      areaCode: code || "---",
      stateCode: "Khác",
      regionName: code ? `Mã vùng ${code} (Chưa xác định)` : "Chưa rõ khu vực",
      tzShort: "ET",
      tzLabel: "Chưa rõ múi giờ",
      ianaTz: "",
      isKnown: false
    };
  }

  // Cache Intl.DateTimeFormat per timezone để tính giờ Mỹ cực nhanh cho 7.445 dòng không tốn CPU
  const fmtCache = {};
  function getFormatter(ianaTz) {
    if (!ianaTz) return null;
    if (!fmtCache[ianaTz]) {
      try {
        fmtCache[ianaTz] = new Intl.DateTimeFormat("en-US", {
          timeZone: ianaTz,
          hour: "2-digit",
          minute: "2-digit",
          hour12: false
        });
      } catch (e) {
        fmtCache[ianaTz] = null;
      }
    }
    return fmtCache[ianaTz];
  }

  function getLocalTimeStatus(ianaTz, nowDate) {
    if (!ianaTz) {
      return {
        timeText: "--:--",
        hour: -1,
        minute: 0,
        totalMins: -1,
        isOpenNow: false,
        status: "unknown",
        label: "Chưa rõ giờ",
        goldenRank: 0,
        goldenRemainingMins: 0,
        minsToNextGolden: 9999
      };
    }
    const fmt = getFormatter(ianaTz);
    if (!fmt) {
      return {
        timeText: "--:--",
        hour: -1,
        minute: 0,
        totalMins: -1,
        isOpenNow: false,
        status: "unknown",
        label: "Chưa rõ giờ",
        goldenRank: 0,
        goldenRemainingMins: 0,
        minsToNextGolden: 9999
      };
    }
    const now = nowDate || new Date();
    const str = fmt.format(now); // e.g. "14:08" or "24:08"
    const parts = str.split(":");
    let hr = parseInt(parts[0], 10);
    if (hr === 24) hr = 0;
    const min = parts[1] || "00";
    const minNum = parseInt(min, 10) || 0;
    const totalMins = hr * 60 + minNum;
    const h12 = hr % 12 === 0 ? 12 : hr % 12;
    const ampm = hr >= 12 ? "PM" : "AM";
    const timeText = `${h12}:${min} ${ampm}`;

    // Khung giờ mở cửa chuẩn Tiệm Nail tại Mỹ: 9:30 AM (570p) – 7:00 PM (1140p) giờ địa phương
    // Khung Giờ Vàng dễ gặp chủ nhất: Sáng 9:30–11:30 AM (570–689p) & Chiều 2:00–5:00 PM (840–1019p)
    if (totalMins >= 570 && totalMins < 690) {
      return {
        timeText, hour: hr, minute: minNum, totalMins, isOpenNow: true,
        status: "golden", label: "Đang mở • Giờ vàng sáng",
        goldenRank: 5, goldenRemainingMins: 690 - totalMins, minsToNextGolden: 0
      };
    } else if (totalMins >= 690 && totalMins < 840) {
      return {
        timeText, hour: hr, minute: minNum, totalMins, isOpenNow: true,
        status: "open", label: "Đang mở cửa",
        goldenRank: 4, goldenRemainingMins: 0, minsToNextGolden: 840 - totalMins
      };
    } else if (totalMins >= 840 && totalMins < 1020) {
      return {
        timeText, hour: hr, minute: minNum, totalMins, isOpenNow: true,
        status: "golden", label: "Đang mở • Giờ vàng chiều",
        goldenRank: 5, goldenRemainingMins: 1020 - totalMins, minsToNextGolden: 0
      };
    } else if (totalMins >= 1020 && totalMins <= 1140) {
      return {
        timeText, hour: hr, minute: minNum, totalMins, isOpenNow: true,
        status: "busy", label: "Đang mở (Cuối ngày)",
        goldenRank: 3, goldenRemainingMins: 0, minsToNextGolden: (1440 - totalMins) + 570
      };
    } else if (totalMins >= 510 && totalMins < 570) {
      return {
        timeText, hour: hr, minute: minNum, totalMins, isOpenNow: false,
        status: "early", label: "Sắp vào giờ vàng (9:30 AM)",
        goldenRank: 2, goldenRemainingMins: 0, minsToNextGolden: 570 - totalMins
      };
    }
    const minsToMorning = totalMins < 570 ? (570 - totalMins) : ((1440 - totalMins) + 570);
    return {
      timeText, hour: hr, minute: minNum, totalMins, isOpenNow: false,
      status: "closed", label: "Đã đóng cửa",
      goldenRank: 1, goldenRemainingMins: 0, minsToNextGolden: minsToMorning
    };
  }

  // So sánh ưu tiên Giờ Vàng giữa 2 tiệm:
  //   1) Rank 5 (Giờ vàng 9:30–11:30 AM & 2:00–5:00 PM) -> Rank 4 (Đang mở) -> Rank 3 (Cuối ngày) -> Rank 2 (Sắp mở) -> Rank 1 (Đóng cửa) -> Rank 0 (Chưa rõ)
  //   2) Cùng đang trong Giờ Vàng: ưu tiên múi giờ còn nhiều thời gian Giờ Vàng hơn (vừa mới mở cửa)
  //   3) Cùng ngoài Giờ Vàng: ưu tiên múi giờ sắp chạm Giờ Vàng kế tiếp sớm nhất (ET -> CT -> MT -> PT)
  function compareGoldenPriority(aInfo, bInfo) {
    const ar = aInfo ? (aInfo.goldenRank || 0) : 0;
    const br = bInfo ? (bInfo.goldenRank || 0) : 0;
    if (ar !== br) return br - ar;
    if (ar === 5) {
      const aRem = aInfo ? (aInfo.goldenRemainingMins || 0) : 0;
      const bRem = bInfo ? (bInfo.goldenRemainingMins || 0) : 0;
      if (aRem !== bRem) return bRem - aRem;
    } else if (ar > 0) {
      const aWait = aInfo ? (aInfo.minsToNextGolden ?? 9999) : 9999;
      const bWait = bInfo ? (bInfo.minsToNextGolden ?? 9999) : 9999;
      if (aWait !== bWait) return aWait - bWait;
    }
    return 0;
  }

  function formatMinsUntilLabel(mins) {
    const m = Math.max(0, Math.round(Number(mins) || 0));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h > 0 && r > 0) return `${h}g ${r}p`;
    if (h > 0) return `${h} giờ`;
    return `${r} phút`;
  }

  window.NailAreaEngine = {
    AREA_MAP,
    TZ_LABELS,
    normalizeUSPhone,
    formatUSPhone,
    lookupAreaInfo,
    getLocalTimeStatus,
    compareGoldenPriority,
    formatMinsUntilLabel
  };
})();
